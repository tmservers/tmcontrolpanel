import { createPrismaClient, type DbClient } from "@tmcontrolpanel/db";
import pino from "pino";
import type { Config } from "./config";
import type { Logger } from "./core/logger";
import { TemplateRenderer } from "./core/manialink/template-renderer";
import { metrics } from "./core/metrics";
import { installFirstPartyPlugins } from "./core/plugins/first-party";
import { MarketplaceWatcher } from "./core/plugins/marketplace-watcher";
import { PackageLoader } from "./core/plugins/sandbox/package-loader";
import { systemClock } from "./core/ports";
import { registerServerMetrics } from "./core/server/server-metrics";
import { ServerRegistry } from "./core/server/server-registry";
import {
  ServerRuntime,
  type RuntimeDependencies,
} from "./core/server/server-runtime";
import { controllerLabel } from "./core/version";
import { WebhookDispatcher } from "./core/webhooks/webhook-dispatcher";
import { TicketVerifier } from "./http/ws/ticket-verifier";
import { R2ObjectStore } from "./infra/archive/r2-store";
import { SpoolEventArchive } from "./infra/archive/spool-archive";
import {
  PrismaChatLogRepository,
  PrismaFirstPartyRepository,
  PrismaGroupBanRepository,
  PrismaMapRepository,
  PrismaMatchRepository,
  PrismaNotificationRepository,
  PrismaPlayerRepository,
  PrismaPlayerSessionRepository,
  PrismaPluginCatalogRepository,
  PrismaPluginPackageRepository,
  PrismaPluginStorageRepository,
  PrismaRecordRepository,
  PrismaScheduledTaskRepository,
  PrismaServerRepository,
  PrismaUiModuleRepository,
  PrismaWatchdogEventRepository,
} from "./infra/db/prisma-repositories";
import { PrismaWebhookRepository } from "./infra/db/prisma-webhook-repository";
import { waitForSchema } from "./infra/db/schema";
import { PrismaSystemCommandServices } from "./infra/db/system-command-services";
import { FileManagerClient } from "./infra/filemanager/file-manager-client";
import { loadFirstPartyPackages } from "./infra/first-party-packages";
import { EvotmGbxSession } from "./infra/gbx/evotm-session";
import { HttpCodriverClient } from "./infra/http/codriver-client";
import { HttpsPluginClient } from "./infra/http/plugin-http-client";
import { HttpWatchdogRecoveryClient } from "./infra/http/watchdog-recovery-client";
import { HttpWebhookSender } from "./infra/http/webhook-sender";
import { HttpMarketplaceIndexSource } from "./infra/marketplace/index-source";
import { NadeoClient } from "./infra/nadeo/nadeo-client";
import { RedisCache } from "./infra/redis/cache";
import { RedisClusterStore } from "./infra/redis/cluster-store";
import { RedisConnectionStateStore } from "./infra/redis/connection-state-store";
import { RedisJukeboxStore } from "./infra/redis/jukebox-store";
import { RedisRateLimiter } from "./infra/redis/rate-limiter";
import { createRedis } from "./infra/redis/redis";
import { loadSandboxAssets } from "./infra/sandbox-assets";
import { sentryErrorReporter } from "./infra/sentry-reporter";
import { loadTemplateSources } from "./infra/templates";

function createWebhooks(
  config: Config,
  db: DbClient,
  log: Logger,
  ownedServerIds: () => string[],
) {
  return new WebhookDispatcher({
    repo: new PrismaWebhookRepository(db),
    sender: new HttpWebhookSender(config.WEBHOOK_ALLOWED_PRIVATE_HOSTS),
    clock: systemClock,
    log: log.child({ module: "webhooks" }),
    ownedServerIds,
  });
}

// Connections every process needs: the front, each worker and the single-process mode
export function createBase(config: Config, name = "service") {
  const log = pino({ level: config.LOG_LEVEL }).child({ process: name });
  const db = createPrismaClient({ datasourceUrl: config.DATABASE_URL });
  const redis = createRedis(config.REDIS_URI, log, "commands");
  // Subscriber connections cannot run normal commands
  const subscriber = createRedis(config.REDIS_URI, log, "subscriber");
  return {
    log,
    db,
    redis,
    subscriber,
    // Test sends from the panel; they belong to no server, so any process may make them
    webhookTester: createWebhooks(config, db, log, () => []),
    cluster: new RedisClusterStore(redis, subscriber),
    tickets: new TicketVerifier(config.WS_TICKET_SECRET, systemClock),
    waitForSchema: () => waitForSchema(db, log),
    installFirstPartyPlugins: async () =>
      installFirstPartyPlugins(
        await loadFirstPartyPackages(config.MARKETPLACE_INDEX_URL, log),
        new PrismaFirstPartyRepository(db),
        log.child({ module: "first-party" }),
      ),
    async close() {
      subscriber.disconnect();
      redis.disconnect();
      await db.$disconnect();
    },
  };
}

export type Base = ReturnType<typeof createBase>;

// Watches the marketplace for withdrawn plugin versions; disable reaches the owning runtime
export function createMarketplace(
  config: Config,
  base: Base,
  disable: (
    install: { serverId: string; pluginId: string; name: string },
    reason: string,
  ) => Promise<void>,
) {
  if (!config.MARKETPLACE_INDEX_URL || config.MARKETPLACE_CHECK_MINUTES <= 0)
    return null;
  const log = base.log.child({ module: "marketplace" });
  return new MarketplaceWatcher({
    source: new HttpMarketplaceIndexSource(config.MARKETPLACE_INDEX_URL, log),
    catalog: new PrismaPluginCatalogRepository(base.db),
    disable,
    clock: systemClock,
    log,
    intervalMs: config.MARKETPLACE_CHECK_MINUTES * 60_000,
  });
}

function registerArchiveMetrics(archive: SpoolEventArchive) {
  const stats = () => archive.metricsSnapshot();
  metrics.gauge(
    "tmcp_event_archive_spool_bytes",
    "Event spool directory size in bytes, shared by the workers of a node",
    () => stats().spoolBytes,
  );
  metrics.collectedCounter(
    "tmcp_event_archive_events_total",
    "Events written to the archive spool",
    () => stats().events,
  );
  metrics.collectedCounter(
    "tmcp_event_archive_dropped_events_total",
    "Events dropped because the spool was full or unwritable",
    () => stats().dropped,
  );
  metrics.collectedCounter(
    "tmcp_event_archive_uploaded_bytes_total",
    "Compressed bytes uploaded to the archive bucket",
    () => stats().uploaded,
  );
}

// Recording is optional, so a spool that cannot be used must not stop the game servers
async function createArchive(config: Config, base: Base) {
  if (!config.EVENT_ARCHIVE_ENDPOINT) return undefined;
  const log = base.log.child({ module: "archive" });
  const archive = new SpoolEventArchive({
    dir: config.EVENT_ARCHIVE_SPOOL_DIR,
    instance: `${config.GBX_WORKER_ID ?? config.GBX_NODE_ID}-${process.pid}-${Date.now().toString(36)}`,
    store: new R2ObjectStore({
      endpoint: config.EVENT_ARCHIVE_ENDPOINT,
      bucket: config.EVENT_ARCHIVE_BUCKET,
      accessKeyId: config.EVENT_ARCHIVE_ACCESS_KEY_ID,
      secretAccessKey: config.EVENT_ARCHIVE_SECRET_ACCESS_KEY,
    }),
    clock: systemClock,
    log,
    maxSpoolBytes: config.EVENT_ARCHIVE_SPOOL_MB * 1024 * 1024,
    skipReplies: config.EVENT_ARCHIVE_SKIP_REPLIES,
  });
  try {
    await archive.start();
    registerArchiveMetrics(archive);
    return archive;
  } catch (error) {
    log.error({ err: error }, "Event archive is off: the spool is unusable");
    return undefined;
  }
}

// Composition root for the GBX runtimes: the only place that picks concrete implementations
export async function createContainer(
  config: Config,
  base: Base = createBase(config),
) {
  const { log, db, redis } = base;

  const players = new PrismaPlayerRepository(db);
  const servers = new PrismaServerRepository(db);
  const rateLimiter = new RedisRateLimiter(redis);
  const nadeo = new NadeoClient({
    config: {
      serverLogin: config.NADEO_SERVER_LOGIN,
      serverPassword: config.NADEO_SERVER_PASSWORD,
      contact: config.NADEO_CONTACT,
      clientId: config.NADEO_CLIENT_ID,
      clientSecret: config.NADEO_CLIENT_SECRET,
    },
    cache: new RedisCache(redis),
    rateLimit: (key, fn) => rateLimiter.run(key, fn),
    log: log.child({ module: "nadeo" }),
  });

  // Marketplace and uploaded plugins run in QuickJS sandboxes
  const packages = new PackageLoader(new PrismaPluginPackageRepository(db), {
    assets: await loadSandboxAssets(config.templatesDir),
    storage: new PrismaPluginStorageRepository(db),
    http: new HttpsPluginClient(config.NADEO_CONTACT),
    clock: systemClock,
  });

  const archive = await createArchive(config, base);
  // Retries only the servers this process holds the lease of
  const webhooks = createWebhooks(config, db, log, () =>
    registry.list().map((runtime) => runtime.serverId),
  );

  const runtimeDeps: RuntimeDependencies = {
    log,
    controller: controllerLabel(config.APP_REVISION),
    clock: systemClock,
    sessionFactory: () => new EvotmGbxSession(log.child({ module: "gbx" })),
    renderer: new TemplateRenderer(loadTemplateSources(config.templatesDir)),
    // Every plugin is a package now; first-party ones are installed on start
    plugins: [],
    packages,
    servers,
    players,
    users: players,
    maps: new PrismaMapRepository(db),
    matches: new PrismaMatchRepository(db),
    records: new PrismaRecordRepository(db),
    notifications: new PrismaNotificationRepository(db),
    jukebox: new RedisJukeboxStore(redis),
    mapMetadata: nadeo,
    nadeo,
    files: new FileManagerClient(db, process.env.SECRETS_KEY ?? ""),
    errors: sentryErrorReporter,
    systemCommands: new PrismaSystemCommandServices(db, redis),
    codriver: config.PANEL_INTERNAL_URL
      ? new HttpCodriverClient(
          config.PANEL_INTERNAL_URL,
          config.PANEL_INTERNAL_TOKEN,
        )
      : undefined,
    watchdogRecovery: config.PANEL_INTERNAL_URL
      ? new HttpWatchdogRecoveryClient(
          config.PANEL_INTERNAL_URL,
          config.PANEL_INTERNAL_TOKEN,
        )
      : undefined,
    archive,
    scheduledTasks: new PrismaScheduledTaskRepository(db),
    events: webhooks,
    connectionStates: new RedisConnectionStateStore(redis),
    uiModules: new PrismaUiModuleRepository(db),
    groupBans: new PrismaGroupBanRepository(db),
    chatLog: new PrismaChatLogRepository(db),
    watchdogEvents: new PrismaWatchdogEventRepository(db),
    playerSessions: new PrismaPlayerSessionRepository(db),
  };

  const registry = new ServerRegistry({
    servers,
    createRuntime: (serverId) => new ServerRuntime(serverId, runtimeDeps),
    log: log.child({ module: "registry" }),
    enabledServerIds: config.GBX_SERVICE_ENABLED_SERVERS,
  });
  registerServerMetrics(registry);

  webhooks.start();

  return {
    ...base,
    registry,
    servers,
    webhooks,
    async close() {
      await registry.shutdown();
      await webhooks.stop();
      await archive?.close();
      await base.close();
    },
  };
}

export type Container = Awaited<ReturnType<typeof createContainer>>;
