import * as Sentry from "@sentry/node";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { loadConfig, type Config } from "./config";
import {
  createBase,
  createContainer,
  createMarketplace,
  type Base,
} from "./container";
import { CloudPowerTicker } from "./core/cloud-power-ticker";
import { ClusterGateway } from "./core/cluster/cluster-gateway";
import { LocalGateway, type ServerGateway } from "./core/cluster/gateway";
import { NodeMetricsPublisher } from "./core/cluster/node-metrics";
import { clusterKeys, type ControlMessage } from "./core/cluster/protocol";
import { runExclusive, SingletonJob } from "./core/cluster/singleton";
import { WorkerSupervisor } from "./core/cluster/supervisor";
import { AppError } from "./core/errors";
import {
  mergeFamilies,
  metrics,
  registerProcessMetrics,
  type MetricFamily,
} from "./core/metrics";
import type { MarketplaceWatcher } from "./core/plugins/marketplace-watcher";
import { systemClock } from "./core/ports";
import { buildApp } from "./http/app";
import { listenMetrics, type CollectMetrics } from "./http/metrics";
import { HttpCloudPowerClient } from "./infra/http/cloud-power-client";
import { subscribeToLifecycleEvents } from "./infra/redis/lifecycle-subscriber";

// Flags withdrawn plugin versions before servers load their plugins, without holding up startup
async function checkMarketplace(
  marketplace: MarketplaceWatcher | null,
  base: Base,
) {
  if (!marketplace) return;
  await Promise.race([
    marketplace
      .check()
      .catch((error) =>
        base.log.warn({ err: error }, "Could not check the plugin marketplace"),
      ),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
}

// GBX_WORKERS=0: connections, HTTP and sockets all in this process, as before the cluster
async function startSingleProcess(config: Config) {
  const container = await createContainer(config);
  const { log, registry } = container;
  const gateway = new LocalGateway(registry, log);
  const marketplace = createMarketplace(
    config,
    container,
    async (install, reason) => {
      await registry
        .find(install.serverId)
        ?.disablePlugin(install.pluginId, install.name, reason);
    },
  );
  const cloudPowerTicker = config.PANEL_INTERNAL_URL
    ? new CloudPowerTicker({
        client: new HttpCloudPowerClient(
          config.PANEL_INTERNAL_URL,
          config.PANEL_INTERNAL_TOKEN,
        ),
        clock: systemClock,
        log,
      })
    : null;

  const unsubscribe = await subscribeToLifecycleEvents(
    container.subscriber,
    (event) => registry.handleLifecycleEvent(event),
    log,
  );
  // Registry packages move installs from before the marketplace onto packaged plugins
  await container.waitForSchema();
  await container.installFirstPartyPlugins();
  await checkMarketplace(marketplace, container);
  await registry.startAll();
  const collect = async () => metrics.collect();
  const nodeMetrics = new NodeMetricsPublisher({
    nodeId: config.GBX_NODE_ID,
    collect,
    gateway,
    clock: systemClock,
    log,
  });
  const app = await listen(config, container, gateway, collect, nodeMetrics);
  const stopMetrics = await serveMetrics(config, collect);
  marketplace?.start(false);
  cloudPowerTicker?.start();

  return async () => {
    marketplace?.stop();
    cloudPowerTicker?.stop();
    await stopMetrics();
    await app.close();
    await unsubscribe().catch(() => undefined);
    await container.close();
  };
}

// The front serves HTTP and sockets and supervises the workers; it never opens a GBX connection
async function startFront(config: Config) {
  const base = createBase(config, "front");
  const { log, cluster } = base;
  const frontId = `${config.GBX_NODE_ID}:front.${Date.now().toString(36)}`;
  const gateway = new ClusterGateway({
    frontId,
    store: cluster,
    clock: systemClock,
    log,
  });
  await gateway.start();

  const marketplace = createMarketplace(
    config,
    base,
    async (install, reason) => {
      try {
        await gateway.call(install.serverId, "disablePlugin", {
          pluginId: install.pluginId,
          name: install.name,
          reason,
        });
      } catch (error) {
        // Not running anywhere: the server loads without the withdrawn version next time
        if (!(error instanceof AppError && error.code === "ServerUnavailable"))
          throw error;
      }
    },
  );
  const cloudPowerTicker = config.PANEL_INTERNAL_URL
    ? new CloudPowerTicker({
        client: new HttpCloudPowerClient(
          config.PANEL_INTERNAL_URL,
          config.PANEL_INTERNAL_TOKEN,
        ),
        clock: systemClock,
        log,
      })
    : null;

  // One node installs and checks; the others wait, so workers load plugins after it is done
  await base.waitForSchema();
  await runExclusive(
    cluster,
    "first-party",
    frontId,
    async () => {
      await base.installFirstPartyPlugins();
      await checkMarketplace(marketplace, base);
    },
    log,
  );

  const supervisor = new WorkerSupervisor({
    count: config.GBX_WORKERS,
    nodeId: config.GBX_NODE_ID,
    entry: workerEntry(),
    store: cluster,
    log: log.child({ module: "supervisor" }),
  });
  supervisor.start();
  // Restart requests go to every front; only the one running that worker acts on it
  const stopControl = await cluster.subscribe(clusterKeys.control, (raw) => {
    try {
      const message = JSON.parse(raw) as ControlMessage;
      if (message.action === "restartWorker")
        supervisor.restart(message.workerId);
    } catch {
      log.warn("Ignoring malformed cluster control message");
    }
  });

  const collect = frontMetrics(supervisor);
  const nodeMetrics = new NodeMetricsPublisher({
    nodeId: config.GBX_NODE_ID,
    collect,
    gateway,
    clock: systemClock,
    log,
    store: cluster,
  });
  const app = await listen(config, base, gateway, collect, nodeMetrics);
  const stopMetrics = await serveMetrics(config, collect);
  nodeMetrics.start();
  const marketplaceJob = marketplace
    ? new SingletonJob(
        cluster,
        "marketplace",
        frontId,
        {
          start: () => marketplace.start(false),
          stop: () => marketplace.stop(),
        },
        log,
      )
    : null;
  marketplaceJob?.start();
  const cloudPowerJob = cloudPowerTicker
    ? new SingletonJob(
        cluster,
        "cloud-power",
        frontId,
        {
          start: () => cloudPowerTicker.start(),
          stop: () => cloudPowerTicker.stop(),
        },
        log,
      )
    : null;
  cloudPowerJob?.start();
  log.info(
    { workers: config.GBX_WORKERS, nodeId: config.GBX_NODE_ID },
    "GBX front started",
  );

  return async () => {
    await nodeMetrics.stop();
    await stopMetrics();
    await app.close();
    await marketplaceJob?.stop();
    await cloudPowerJob?.stop();
    await stopControl().catch(() => undefined);
    await supervisor.stop();
    await gateway.stop();
    await base.close();
  };
}

// The front's own metrics plus a snapshot from each local worker, collected over IPC
function frontMetrics(supervisor: WorkerSupervisor): CollectMetrics {
  const up = metrics.gauge(
    "tmcp_metrics_worker_up",
    "Whether a local worker answered the last metrics scrape, by worker slot",
  );
  metrics.gauge(
    "tmcp_cluster_workers_live",
    "Worker processes running on this node",
    () => supervisor.liveCount(),
  );
  return async () => {
    const workers = await supervisor.collectMetrics();
    const snapshots: MetricFamily[][] = [];
    for (const { slot, families } of workers) {
      up.set(families ? 1 : 0, { worker: String(slot) });
      if (families) snapshots.push(families);
    }
    return mergeFamilies([metrics.collect(), ...snapshots]);
  };
}

// Optional metrics-only listener without auth, for an internal interface
async function serveMetrics(config: Config, collect: CollectMetrics) {
  if (!config.METRICS_PORT) return async () => undefined;
  const server = await listenMetrics(
    config.METRICS_HOST,
    config.METRICS_PORT,
    collect,
  );
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}

async function listen(
  config: Config,
  base: Base,
  gateway: ServerGateway,
  collect: CollectMetrics,
  nodeMetrics: NodeMetricsPublisher,
) {
  const app = await buildApp({
    gateway,
    log: base.log,
    serviceToken: config.GBX_SERVICE_TOKEN,
    tickets: base.tickets,
    allowedOrigins: config.WS_ALLOWED_ORIGINS,
    webhooks: base.webhookTester,
    metrics: config.METRICS_TOKEN
      ? { token: config.METRICS_TOKEN, collect }
      : undefined,
    metricsOverview: () => nodeMetrics.overview(),
  });
  await app.listen({ host: config.HOST, port: config.PORT });
  return app;
}

// worker.ts under tsx in development, the bundled worker.js in production
function workerEntry(): string {
  const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  return fileURLToPath(new URL(`./worker${ext}`, import.meta.url));
}

async function main() {
  const config = loadConfig();

  if (config.SENTRY_DSN) {
    Sentry.init({
      dsn: config.SENTRY_DSN,
      environment: config.SENTRY_ENVIRONMENT ?? config.NODE_ENV,
    });
  }

  // Process-level messages go through pino too, so they land in the same JSON log stream
  const log = pino({ level: config.LOG_LEVEL }).child({ process: "main" });
  registerProcessMetrics();
  metrics.setDefaultLabels({
    node: config.GBX_NODE_ID,
    worker: config.GBX_WORKERS === 0 ? "main" : "front",
  });
  process.on("unhandledRejection", (reason) => {
    log.error({ err: reason }, "Unhandled promise rejection");
    Sentry.captureException(reason);
  });

  const stop =
    config.GBX_WORKERS === 0
      ? await startSingleProcess(config)
      : await startFront(config);

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, "Shutting down");
    await stop().catch((error) => log.error({ err: error }, "Shutdown failed"));
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
