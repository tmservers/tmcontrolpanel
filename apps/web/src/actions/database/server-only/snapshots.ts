import { saveServerSettingsAs } from "@/actions/gbx/server-only/server";
import {
  ServerSettingsSchema,
  type ServerSettingsSchemaType,
} from "@/forms/server/settings/settings-schema";
import { requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  gbxService,
  getGbxClient,
  publishServerEvent,
} from "@/lib/gbx-service";
import { getLogger } from "@/lib/logger";
import { getErrorMessage } from "@/lib/utils";
import { readServerSettings } from "@/services/gbx/server";
import { storedManifest } from "@/services/plugins";
import { ServerError } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import {
  AUTO_SNAPSHOT_COOLDOWN_MS,
  MAX_AUTO_SNAPSHOTS,
  SNAPSHOT_DATA_VERSION,
  serverPermissions,
  snapshotDataSchema,
  validatePluginConfig,
  type ServerSnapshotData,
  type SnapshotMap,
  type SnapshotScalar,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";
import "server-only";
import { logAudit } from "./audit-logs";

type ScriptSettings = Record<string, string | number | boolean>;
type DefaultOptions = ServerSettingsSchemaType["defaultOptions"];

// Passwords stay out of snapshots; a restore keeps the target's own
const PASSWORD_KEYS = new Set(["Password", "PasswordForSpectator"]);
const OPTION_KEYS: (keyof DefaultOptions)[] = [
  "Name",
  "Comment",
  "NextCallVoteTimeOut",
  "CallVoteRatio",
  "HideServer",
  "NextMaxPlayers",
  "NextMaxSpectators",
  "KeepPlayerSlots",
  "AutoSaveReplays",
  "DisableHorns",
  "DisableServiceAnnounces",
];
const MAP_PAGE_SIZE = 1000;

export async function assertServerExists(serverId: string): Promise<void> {
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
}

async function readMapList(serverId: string): Promise<SnapshotMap[]> {
  const client = getGbxClient(serverId);
  const maps: SnapshotMap[] = [];
  for (let start = 0; ; start += MAP_PAGE_SIZE) {
    const page = await client
      .call<{ FileName: string; UId: string; Name: string }[]>(
        "GetMapList",
        MAP_PAGE_SIZE,
        start,
      )
      // An empty map list is reported as an error
      .catch((error) => {
        if (start === 0 && /no map|empty/i.test(getErrorMessage(error)))
          return [];
        throw error;
      });
    if (!Array.isArray(page) || page.length === 0) break;
    maps.push(
      ...page.map((map) => ({
        file: map.FileName,
        uid: map.UId,
        name: map.Name,
      })),
    );
    if (page.length < MAP_PAGE_SIZE) break;
  }
  return maps;
}

function flattenServerSettings(
  settings: ServerSettingsSchemaType,
): Record<string, SnapshotScalar> {
  const { defaultOptions, ...rest } = settings;
  const flat: Record<string, SnapshotScalar> = {};
  for (const [key, value] of Object.entries({ ...defaultOptions, ...rest })) {
    if (PASSWORD_KEYS.has(key) || value === undefined) continue;
    flat[key] = value as SnapshotScalar;
  }
  return flat;
}

// Reads the server's current configuration; callers check permissions
export async function captureSnapshotData(
  serverId: string,
): Promise<ServerSnapshotData> {
  const client = getGbxClient(serverId);
  const [settings, script, scriptSettings, maps, plugins] = await Promise.all([
    readServerSettings(serverId),
    client.call<{ CurrentValue: string }>("GetScriptName"),
    client.call<ScriptSettings>("GetModeScriptSettings"),
    readMapList(serverId),
    getClient().serverPlugins.findMany({
      where: { serverId },
      select: {
        pluginId: true,
        enabled: true,
        config: true,
        plugin: { select: { name: true } },
        version: { select: { version: true } },
      },
      orderBy: { pluginId: "asc" },
    }),
  ]);

  return {
    version: SNAPSHOT_DATA_VERSION,
    server: flattenServerSettings(settings),
    game: { script: script.CurrentValue, settings: scriptSettings ?? {} },
    maps,
    plugins: plugins.map((row) => ({
      pluginId: row.pluginId,
      slug: row.plugin.name,
      enabled: row.enabled,
      version: row.version?.version ?? null,
      config:
        row.config &&
        typeof row.config === "object" &&
        !Array.isArray(row.config)
          ? (row.config as Record<string, unknown>)
          : null,
    })),
  };
}

export function parseSnapshotData(data: unknown): ServerSnapshotData {
  const parsed = snapshotDataSchema.safeParse(data);
  if (!parsed.success) {
    throw new ServerError(
      "This snapshot was saved in a format this panel can't read",
      "InvalidSnapshot",
    );
  }
  return parsed.data;
}

export async function saveSnapshot(
  serverId: string,
  name: string,
  data: ServerSnapshotData,
  options: {
    userId: string | null;
    trigger: "manual" | "auto";
    reason?: string;
  },
) {
  return getClient().serverSnapshots.create({
    data: {
      serverId,
      name,
      trigger: options.trigger,
      reason: options.reason,
      data: data as unknown as Prisma.InputJsonValue,
      createdById: options.userId,
    },
    select: { id: true, name: true, createdAt: true },
  });
}

export async function createSnapshotAs(
  actor: Actor,
  serverId: string,
  name: string,
): Promise<{ id: string }> {
  requirePermission(actor, serverPermissions.admin, serverId);
  await assertServerExists(serverId);

  const data = await captureSnapshotData(serverId).catch((error) => {
    throw new ServerError(
      `Could not read the server's configuration: ${getErrorMessage(error)}`,
      "SnapshotCaptureError",
    );
  });
  const snapshot = await saveSnapshot(serverId, name, data, {
    userId: actor.userId,
    trigger: "manual",
  });
  await logAudit(actor.userId, serverId, "server.snapshots.create", {
    id: snapshot.id,
    name,
  });
  return { id: snapshot.id };
}

const AUTO_NAMES: Record<string, string> = {
  "server.maps.maplist.add": "Before adding maps",
  "server.maps.maplist.remove": "Before removing maps",
  "server.maps.maplist.reorder": "Before reordering maps",
  "server.game.matchsettings.load": "Before loading match settings",
  "server.game.playlist.append": "Before appending a playlist",
  "server.game.playlist.insert": "Before inserting a playlist",
  "server.snapshots.restore": "Before restoring a snapshot",
  "server.snapshots.clone": "Before cloning a snapshot onto this server",
};

// Takes an automatic snapshot before a bulk change. Never throws: a failed snapshot must not
// block the change itself. `force` skips the cooldown, for restores.
export async function autoSnapshot(
  serverId: string,
  userId: string | null,
  reason: string,
  force = false,
): Promise<void> {
  const db = getClient();
  try {
    if (!force) {
      const recent = await db.serverSnapshots.findFirst({
        where: {
          serverId,
          trigger: "auto",
          deletedAt: null,
          createdAt: { gt: new Date(Date.now() - AUTO_SNAPSHOT_COOLDOWN_MS) },
        },
        select: { id: true },
      });
      if (recent) return;
    }

    const data = await captureSnapshotData(serverId);
    await saveSnapshot(
      serverId,
      AUTO_NAMES[reason] ?? "Automatic snapshot",
      data,
      {
        userId,
        trigger: "auto",
        reason,
      },
    );

    const stale = await db.serverSnapshots.findMany({
      where: { serverId, trigger: "auto", deletedAt: null },
      orderBy: { createdAt: "desc" },
      skip: MAX_AUTO_SNAPSHOTS,
      select: { id: true },
    });
    if (stale.length > 0) {
      await db.serverSnapshots.deleteMany({
        where: { id: { in: stale.map((row) => row.id) } },
      });
    }
  } catch (error) {
    getLogger(serverId).warn(
      { err: error, reason },
      "Could not take an automatic snapshot",
    );
  }
}

async function restoreServerSettings(
  actor: Actor,
  serverId: string,
  server: ServerSnapshotData["server"],
): Promise<void> {
  const current = await readServerSettings(serverId);
  const defaultOptions: Record<string, unknown> = { ...current.defaultOptions };
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(server)) {
    if (PASSWORD_KEYS.has(key)) continue;
    if ((OPTION_KEYS as string[]).includes(key)) defaultOptions[key] = value;
    else rest[key] = value;
  }
  const { defaultOptions: _ignored, ...currentRest } = current;
  const parsed = ServerSettingsSchema.safeParse({
    ...currentRest,
    ...rest,
    defaultOptions,
  });
  if (!parsed.success) {
    throw new ServerError(
      "The snapshot's server settings are not valid",
      "InvalidSnapshot",
    );
  }
  await saveServerSettingsAs(actor, serverId, parsed.data);
}

async function restoreGame(
  actor: Actor,
  serverId: string,
  game: ServerSnapshotData["game"],
  warnings: string[],
): Promise<void> {
  const client = getGbxClient(serverId);
  const script = await client.call<{ CurrentValue: string }>("GetScriptName");
  if (script.CurrentValue !== game.script) {
    await gbxService.setScriptName(serverId, game.script);
    await logAudit(
      actor.userId,
      serverId,
      "server.game.script.edit",
      game.script,
    );
    warnings.push(
      `The mode script changes to ${game.script} on the next map; restore the mode settings again once it runs`,
    );
    return;
  }

  // Only settings the running script knows; the server rejects the whole call otherwise
  const current = await client.call<ScriptSettings>("GetModeScriptSettings");
  const settings: ScriptSettings = {};
  for (const [key, value] of Object.entries(game.settings)) {
    if (value !== null && key in current) settings[key] = value;
  }
  const skipped =
    Object.keys(game.settings).length - Object.keys(settings).length;
  if (skipped > 0) {
    warnings.push(`${skipped} mode settings are unknown to the running script`);
  }
  if (Object.keys(settings).length === 0) return;
  await gbxService.setScriptSettings(serverId, settings);
  await logAudit(
    actor.userId,
    serverId,
    "server.game.scriptsettings.edit",
    settings,
  );
}

async function restoreMaps(
  actor: Actor,
  serverId: string,
  maps: SnapshotMap[],
  warnings: string[],
): Promise<void> {
  const current = await readMapList(serverId);
  const wanted = new Set(maps.map((map) => map.file));
  const present = new Set(current.map((map) => map.file));
  const remove = current
    .map((map) => map.file)
    .filter((file) => !wanted.has(file));
  const add = maps.map((map) => map.file).filter((file) => !present.has(file));

  const change = async (
    action: string,
    filenames: string[],
    run: () => Promise<unknown>,
  ) => {
    try {
      await run();
      await logAudit(actor.userId, serverId, action, filenames);
    } catch (error) {
      await logAudit(
        actor.userId,
        serverId,
        action,
        filenames,
        getErrorMessage(error),
      );
      warnings.push(getErrorMessage(error));
    }
  };

  // Add first so the server never runs out of maps
  if (add.length > 0) {
    await change("server.maps.maplist.add", add, async () => {
      const { count } = await gbxService.addMaps(serverId, add);
      if (count < add.length) {
        warnings.push(
          `${add.length - count} maps could not be added; their files may be missing on this server`,
        );
      }
    });
  }
  if (remove.length > 0) {
    await change("server.maps.maplist.remove", remove, () =>
      gbxService.removeMaps(serverId, remove),
    );
  }

  const after = new Set((await readMapList(serverId)).map((map) => map.file));
  const order = maps.map((map) => map.file).filter((file) => after.has(file));
  if (order.length > 1) {
    await change("server.maps.maplist.reorder", order, () =>
      gbxService.reorderMaps(serverId, order),
    );
  }
}

async function restorePlugins(
  actor: Actor,
  serverId: string,
  plugins: ServerSnapshotData["plugins"],
  warnings: string[],
): Promise<void> {
  const db = getClient();
  const rows = await db.serverPlugins.findMany({
    where: { serverId },
    select: {
      pluginId: true,
      enabled: true,
      plugin: { select: { name: true } },
      version: { select: { manifest: true, yanked: true } },
    },
  });
  const wanted = new Map(plugins.map((plugin) => [plugin.pluginId, plugin]));
  const restored: string[] = [];

  for (const row of rows) {
    const plugin = wanted.get(row.pluginId);
    // Plugins installed after the snapshot are turned off, not uninstalled
    if (!plugin) {
      if (row.enabled) {
        await db.serverPlugins.update({
          where: { serverId_pluginId: { serverId, pluginId: row.pluginId } },
          data: { enabled: false },
        });
        warnings.push(
          `${row.plugin.name} was not in the snapshot and is now disabled`,
        );
      }
      continue;
    }

    const data: Prisma.ServerPluginsUpdateInput = { enabled: plugin.enabled };
    if (plugin.enabled && row.version?.yanked) {
      data.enabled = false;
      warnings.push(
        `${plugin.slug}'s installed version was withdrawn and stays disabled`,
      );
    }
    const schema = storedManifest(row.version?.manifest)?.configSchema;
    if (plugin.config && schema) {
      const result = validatePluginConfig(schema, plugin.config);
      if (result.success) data.config = plugin.config as Prisma.InputJsonValue;
      else
        warnings.push(
          `${plugin.slug}'s settings don't fit the installed version and were kept`,
        );
    } else if (plugin.config) {
      data.config = plugin.config as Prisma.InputJsonValue;
    }
    await db.serverPlugins.update({
      where: { serverId_pluginId: { serverId, pluginId: row.pluginId } },
      data,
    });
    restored.push(plugin.slug);
  }

  const installed = new Set(rows.map((row) => row.pluginId));
  for (const plugin of plugins) {
    if (!installed.has(plugin.pluginId)) {
      warnings.push(`${plugin.slug} is not installed on this server`);
    }
  }

  await publishServerEvent({ type: "server.plugins.updated", serverId });
  await logAudit(actor.userId, serverId, "server.plugins.restore", {
    slugs: restored,
  });
}

// Applies the chosen sections of a snapshot to a server and returns what could not be restored
export async function applySnapshotData(
  actor: Actor,
  serverId: string,
  data: ServerSnapshotData,
  sections: SnapshotSection[],
): Promise<string[]> {
  requirePermission(actor, serverPermissions.admin, serverId);

  const warnings: string[] = [];
  const steps: [SnapshotSection, () => Promise<void>][] = [
    ["server", () => restoreServerSettings(actor, serverId, data.server)],
    ["game", () => restoreGame(actor, serverId, data.game, warnings)],
    ["maps", () => restoreMaps(actor, serverId, data.maps, warnings)],
    ["plugins", () => restorePlugins(actor, serverId, data.plugins, warnings)],
  ];
  for (const [section, run] of steps) {
    if (!sections.includes(section)) continue;
    try {
      await run();
    } catch (error) {
      warnings.push(`${section}: ${getErrorMessage(error)}`);
    }
  }
  return warnings;
}

export async function findSnapshot(serverId: string, snapshotId: string) {
  const row = await getClient().serverSnapshots.findFirst({
    where: { id: snapshotId, serverId, deletedAt: null },
    select: { id: true, name: true, data: true },
  });
  if (!row) throw new ServerError("Snapshot not found", "NotFound");
  return { ...row, data: parseSnapshotData(row.data) };
}

export async function restoreSnapshotAs(
  actor: Actor,
  serverId: string,
  snapshotId: string,
  sections: SnapshotSection[],
): Promise<{ warnings: string[] }> {
  requirePermission(actor, serverPermissions.admin, serverId);
  const snapshot = await findSnapshot(serverId, snapshotId);

  await autoSnapshot(serverId, actor.userId, "server.snapshots.restore", true);
  const warnings = await applySnapshotData(
    actor,
    serverId,
    snapshot.data,
    sections,
  );
  await logAudit(
    actor.userId,
    serverId,
    "server.snapshots.restore",
    { id: snapshot.id, name: snapshot.name, sections },
    warnings.length > 0 ? warnings.join("; ").slice(0, 1000) : undefined,
  );
  return { warnings };
}

export async function cloneSnapshotAs(
  actor: Actor,
  serverId: string,
  snapshotId: string,
  targetServerId: string,
  sections: SnapshotSection[],
): Promise<{ warnings: string[] }> {
  requirePermission(actor, serverPermissions.admin, serverId);
  requirePermission(actor, serverPermissions.admin, targetServerId);
  if (serverId === targetServerId) {
    throw new ServerError(
      "Use restore to apply a snapshot to its own server",
      "ValidationError",
    );
  }
  const snapshot = await findSnapshot(serverId, snapshotId);
  await assertServerExists(targetServerId);

  await autoSnapshot(
    targetServerId,
    actor.userId,
    "server.snapshots.clone",
    true,
  );
  const warnings = await applySnapshotData(
    actor,
    targetServerId,
    snapshot.data,
    sections,
  );
  const details = {
    id: snapshot.id,
    name: snapshot.name,
    sourceServerId: serverId,
    targetServerId,
    sections,
  };
  const error =
    warnings.length > 0 ? warnings.join("; ").slice(0, 1000) : undefined;
  await logAudit(
    actor.userId,
    serverId,
    "server.snapshots.clone",
    details,
    error,
  );
  await logAudit(
    actor.userId,
    targetServerId,
    "server.snapshots.clone",
    details,
    error,
  );
  return { warnings };
}

export async function deleteSnapshotAs(
  actor: Actor,
  serverId: string,
  snapshotId: string,
): Promise<void> {
  requirePermission(actor, serverPermissions.admin, serverId);
  const db = getClient();
  const { count } = await db.serverSnapshots.updateMany({
    where: { id: snapshotId, serverId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) throw new ServerError("Snapshot not found", "NotFound");
  await logAudit(actor.userId, serverId, "server.snapshots.delete", {
    id: snapshotId,
  });
}
