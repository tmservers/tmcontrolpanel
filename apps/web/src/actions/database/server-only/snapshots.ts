import {
  listMapFilesAs,
  listModeScriptsAs,
  readFileBytesAs,
  uploadFilesAs,
} from "@/actions/filemanager/server-only/files";
import { saveServerSettingsAs } from "@/actions/gbx/server-only/server";
import {
  ensureMarketplaceVersion,
  installVersion,
  type ResolvedVersion,
} from "@/actions/server-only/plugins";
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
import { getFileManagerHealth } from "@/lib/managers/file-manager";
import { getKeySnapshotApply, getRedisClient } from "@/lib/redis";
import { getErrorMessage } from "@/lib/utils";
import { readServerSettings } from "@/services/gbx/server";
import { storedManifest } from "@/services/plugins";
import { ServerError } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import {
  AUTO_SNAPSHOT_COOLDOWN_MS,
  MAX_AUTO_SNAPSHOTS,
  resolveDisabledCommands,
  serverPermissions,
  SNAPSHOT_DATA_VERSION,
  SNAPSHOT_SECTION_LABELS,
  snapshotDataSchema,
  validatePluginConfig,
  type ServerSnapshotData,
  type SnapshotMap,
  type SnapshotPlugin,
  type SnapshotScalar,
  type SnapshotSection,
  type SnapshotSectionResult,
  type SnapshotSelection,
} from "@tmcontrolpanel/shared";
import { randomUUID } from "node:crypto";
import "server-only";
import { logAudit, MAX_AUDIT_ERROR_LENGTH } from "./audit-logs";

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

export async function readMapList(serverId: string): Promise<SnapshotMap[]> {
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
    // Snapshots only hold scalars; an automatic list follows the controller instead
    if (Array.isArray(value)) {
      if (!settings.autoDisableCommands) flat[key] = value.join(" ");
      continue;
    }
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
    captureSnapshotPlugins(serverId),
  ]);

  return {
    version: SNAPSHOT_DATA_VERSION,
    server: flattenServerSettings(settings),
    game: { script: script.CurrentValue, settings: scriptSettings ?? {} },
    maps,
    plugins,
  };
}

// The plugin part lives in the database, so it can be read while the server is offline
export async function captureSnapshotPlugins(
  serverId: string,
): Promise<SnapshotPlugin[]> {
  const rows = await getClient().serverPlugins.findMany({
    where: { serverId },
    select: {
      pluginId: true,
      enabled: true,
      config: true,
      plugin: { select: { name: true } },
      version: { select: { version: true } },
    },
    orderBy: { pluginId: "asc" },
  });
  return rows.map((row) => ({
    pluginId: row.pluginId,
    slug: row.plugin.name,
    enabled: row.enabled,
    version: row.version?.version ?? null,
    config:
      row.config && typeof row.config === "object" && !Array.isArray(row.config)
        ? (row.config as Record<string, unknown>)
        : null,
  }));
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

// Takes an automatic snapshot before a bulk change and returns its id, or null when skipped.
// Never throws: a failed snapshot must not block the change itself. `force` skips the cooldown.
export async function autoSnapshot(
  serverId: string,
  userId: string | null,
  reason: string,
  force = false,
): Promise<string | null> {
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
      if (recent) return null;
    }

    const data = await captureSnapshotData(serverId);
    const snapshot = await saveSnapshot(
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
    return snapshot.id;
  } catch (error) {
    getLogger(serverId).warn(
      { err: error, reason },
      "Could not take an automatic snapshot",
    );
    return null;
  }
}

// Drops an automatic snapshot taken for a change that ended up changing nothing
export async function discardAutoSnapshot(
  serverId: string,
  snapshotId: string | null,
): Promise<void> {
  if (!snapshotId) return;
  await getClient()
    .serverSnapshots.deleteMany({
      where: { id: snapshotId, serverId, trigger: "auto" },
    })
    .catch((error) =>
      getLogger(serverId).warn(
        { err: error, snapshotId },
        "Could not discard an automatic snapshot",
      ),
    );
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
    else if (key === "disabledCommands")
      rest[key] = resolveDisabledCommands(String(value ?? "").split(" "));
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

const SCRIPT_SWITCH_TIMEOUT_MS = 60_000;

// Polls until the server runs the given mode script
async function waitForScript(
  serverId: string,
  script: string,
): Promise<boolean> {
  const client = getGbxClient(serverId);
  const deadline = Date.now() + SCRIPT_SWITCH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const current = await client
      .call<{ CurrentValue: string }>("GetScriptName")
      .catch(() => null);
    if (current?.CurrentValue === script) return true;
  }
  return false;
}

async function restoreGame(
  actor: Actor,
  serverId: string,
  game: ServerSnapshotData["game"],
  warnings: Warning[],
  keepScript = false,
  sourceId?: string,
): Promise<void> {
  const client = getGbxClient(serverId);
  const script = await client.call<{ CurrentValue: string }>("GetScriptName");
  if (!keepScript && script.CurrentValue !== game.script) {
    await copyModeScript(actor, sourceId, serverId, game.script, warnings);
    await gbxService.setScriptName(serverId, game.script);
    await logAudit(
      actor.userId,
      serverId,
      "server.game.script.edit",
      game.script,
    );
    // A new mode only starts with a map load, and its settings only exist once it runs
    // The server refuses to jump to the map it is already on, so restart it instead
    const index = await client
      .call<number>("GetCurrentMapIndex")
      .catch(() => -1);
    if (index === 0) {
      await client.call("RestartMap");
      await logAudit(actor.userId, serverId, "server.game.map.restart", 0);
    } else {
      await client.call("JumpToMapIndex", 0);
      await logAudit(actor.userId, serverId, "server.game.map.jump", 0);
    }
    if (!(await waitForScript(serverId, game.script))) {
      warnings.push({
        text: `The mode did not switch to ${game.script} in time; restore the mode settings again once it runs`,
      });
      return;
    }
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
    warnings.push({
      text: `${skipped} mode settings are unknown to the running script`,
    });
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

const COPY_BATCH = 10;
const toSlashes = (file: string) => file.replace(/\\/g, "/");

// Both servers need a working file manager to copy files between them
async function canCopyFiles(
  sourceId: string | undefined,
  targetId: string,
): Promise<boolean> {
  if (!sourceId) return false;
  const [target, source] = await Promise.all([
    getFileManagerHealth(targetId),
    getFileManagerHealth(sourceId),
  ]);
  return target && source;
}

// Copies files under `root`, such as /UserData/Maps, keeping their folders; returns the files that failed
async function copyFiles(
  actor: Actor,
  sourceId: string,
  targetId: string,
  root: string,
  files: string[],
): Promise<string[]> {
  const failed: string[] = [];
  for (let i = 0; i < files.length; i += COPY_BATCH) {
    const formData = new FormData();
    const batch: string[] = [];
    for (const file of files.slice(i, i + COPY_BATCH)) {
      const path = toSlashes(file);
      const slash = path.lastIndexOf("/");
      try {
        const bytes = await readFileBytesAs(actor, sourceId, `${root}/${path}`);
        formData.append(
          "files",
          new File([new Uint8Array(bytes)], path.slice(slash + 1)),
        );
        formData.append(
          "paths[]",
          slash > 0 ? `${root}/${path.slice(0, slash)}` : root,
        );
        batch.push(file);
      } catch {
        failed.push(file);
      }
    }
    if (batch.length === 0) continue;
    try {
      await uploadFilesAs(actor, targetId, formData);
    } catch {
      failed.push(...batch);
    }
  }
  return failed;
}

// Copies a custom mode script the target lacks; built-in scripts are not files on either server
async function copyModeScript(
  actor: Actor,
  sourceId: string | undefined,
  targetId: string,
  script: string,
  warnings: Warning[],
): Promise<void> {
  if (!sourceId || !(await canCopyFiles(sourceId, targetId))) return;
  const path = toSlashes(script);
  // A server without a Scripts folder fails the listing
  const list = (serverId: string) =>
    listModeScriptsAs(actor, serverId).then(
      (files) => files.map(toSlashes),
      () => [] as string[],
    );
  if (!(await list(sourceId)).includes(path)) return;
  if ((await list(targetId)).includes(path)) return;
  const failed = await copyFiles(
    actor,
    sourceId,
    targetId,
    "/UserData/Scripts/Modes",
    [path],
  );
  if (failed.length > 0) {
    warnings.push({
      text: `The mode script ${script} could not be copied from the snapshot's server`,
    });
  }
}

const CHANGE_LABELS: Record<string, string> = {
  "server.maps.maplist.add": "Maps could not be added",
  "server.maps.maplist.remove": "Maps could not be removed",
  "server.maps.maplist.reload": "Replaced maps could not be reloaded",
  "server.maps.maplist.reorder": "The map order could not be restored",
};

async function restoreMaps(
  actor: Actor,
  serverId: string,
  maps: SnapshotMap[],
  warnings: Warning[],
  only?: SnapshotSelection["maps"],
  sourceId?: string,
): Promise<void> {
  const current = await readMapList(serverId);
  const wanted = new Set(maps.map((map) => map.file));
  const currentUid = new Map(current.map((map) => [map.file, map.uid]));
  const remove = current
    .map((map) => map.file)
    .filter((file) => !wanted.has(file))
    .filter((file) => !only || only.remove.includes(file));
  const add = maps
    .map((map) => map.file)
    .filter((file) => !currentUid.has(file))
    .filter((file) => !only || only.add.includes(file));
  // Same file name, but the server holds a different map than the snapshot
  const replace = maps
    .filter((map) => currentUid.has(map.file))
    .filter((map) => currentUid.get(map.file) !== map.uid)
    .map((map) => map.file)
    .filter((file) => !only?.replace || only.replace.includes(file));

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
      warnings.push({
        text: `${CHANGE_LABELS[action] ?? "The map list could not be changed"}: ${getErrorMessage(error)}`,
      });
    }
  };

  const canCopy = await canCopyFiles(sourceId, serverId);
  const copied = new Set<string>();
  const copyFailed = new Set<string>();
  const copyMaps = async (files: string[]) => {
    if (!canCopy || files.length === 0) return;
    const failed = new Set(
      await copyFiles(actor, sourceId!, serverId, "/UserData/Maps", files),
    );
    for (const file of files) {
      if (failed.has(file)) copyFailed.add(file);
      else copied.add(file);
    }
  };

  if (canCopy && add.length + replace.length > 0) {
    const onDisk = new Set(
      (await listMapFilesAs(actor, serverId).catch(() => [])).map(toSlashes),
    );
    await copyMaps([
      ...add.filter((file) => !onDisk.has(toSlashes(file))),
      ...replace,
    ]);
  }

  // Add first so the server never runs out of maps
  if (add.length > 0) {
    await change("server.maps.maplist.add", add, async () => {
      const { count } = await gbxService.addMaps(serverId, add);
      if (count < add.length) {
        warnings.push({
          text: `${add.length - count} maps could not be added; their files may be missing on this server`,
        });
      }
    });
  }

  // Files already on the server may hold another map; reloading picks up copied files
  const snapshotUid = new Map(maps.map((map) => [map.file, map.uid]));
  const wrongMaps = async () =>
    (await readMapList(serverId))
      .filter((map) => add.includes(map.file) || replace.includes(map.file))
      .filter((map) => map.uid !== snapshotUid.get(map.file))
      .map((map) => map.file);
  let wrong = await wrongMaps();
  if (canCopy && wrong.length > 0) {
    await copyMaps(wrong.filter((file) => !copied.has(file)));
    const reload = wrong.filter((file) => copied.has(file));
    if (reload.length > 0) {
      await change("server.maps.maplist.reload", reload, () =>
        gbxService.reorderMaps(serverId, reload),
      );
      wrong = await wrongMaps();
    }
  }
  if (copyFailed.size > 0) {
    warnings.push({
      text: "Map files that could not be copied from the snapshot's server",
      items: [...copyFailed],
    });
  }
  if (wrong.length > 0) {
    warnings.push({
      text: "These map files hold a different map than in the snapshot",
      items: wrong,
      hint: canCopy
        ? undefined
        : sourceId
          ? "Give both servers a file manager to copy the snapshot's version."
          : "The snapshot's version of these maps is no longer on this server.",
    });
  }

  // Never empty the map list, even when none of the snapshot's maps could be added
  const listed = (await readMapList(serverId)).map((map) => map.file);
  const removing = remove.filter((file) => listed.includes(file));
  if (removing.length > 0 && removing.length >= listed.length) {
    warnings.push({
      text: "None of the snapshot's maps could be added, so the current maps were kept",
    });
  } else if (removing.length > 0) {
    await change("server.maps.maplist.remove", removing, () =>
      gbxService.removeMaps(serverId, removing),
    );
  }

  if (only && !only.reorder) return;
  const afterList = (await readMapList(serverId)).map((map) => map.file);
  const after = new Set(afterList);
  const order = maps.map((map) => map.file).filter((file) => after.has(file));
  // Maps kept on purpose that aren't in the snapshot go after the snapshot's maps
  const inOrder = new Set(order);
  order.push(...afterList.filter((file) => !inOrder.has(file)));
  if (order.length > 1 && order.some((file, i) => file !== afterList[i])) {
    await change("server.maps.maplist.reorder", order, () =>
      gbxService.reorderMaps(serverId, order),
    );
  }
}

// Finds the snapshot's plugin version on this panel, downloading marketplace versions when needed
async function resolveSnapshotPlugin(
  actor: Actor,
  plugin: SnapshotPlugin,
): Promise<ResolvedVersion> {
  const db = getClient();
  const row = await db.plugins.findFirst({
    where: { id: plugin.pluginId, deletedAt: null },
    select: { id: true, name: true, source: true, ownerId: true },
  });
  if (!row) {
    throw new ServerError("no longer on this panel", "PluginNotFound");
  }
  if (!plugin.version) {
    throw new ServerError("the snapshot has no version", "PluginNotFound");
  }
  if (row.source === "marketplace") {
    return ensureMarketplaceVersion(row.name, plugin.version);
  }
  if (row.source !== "upload") {
    throw new ServerError(
      "built-in plugins can't be installed",
      "PluginNotFound",
    );
  }
  // Same rule as installing an upload by hand: panel admins or the uploader
  if (!actor.claims.admin && row.ownerId !== actor.userId) {
    throw new ServerError("uploaded by another user", "PluginNotFound");
  }
  const version = await db.pluginVersions.findFirst({
    where: { pluginId: row.id, version: plugin.version },
    select: { id: true, manifest: true, yanked: true },
  });
  if (!version) {
    throw new ServerError(
      `version ${plugin.version} is no longer on this panel`,
      "PluginNotFound",
    );
  }
  if (version.yanked) {
    throw new ServerError(
      `version ${plugin.version} was withdrawn`,
      "PluginYanked",
    );
  }
  return {
    pluginId: row.id,
    versionId: version.id,
    capabilities: storedManifest(version.manifest)?.capabilities ?? [],
  };
}

// Installs the snapshot's plugins this server doesn't have, granting what their version asks for
async function installMissingPlugins(
  actor: Actor,
  serverId: string,
  plugins: SnapshotPlugin[],
  warnings: Warning[],
  only?: Set<string>,
): Promise<void> {
  const rows = await getClient().serverPlugins.findMany({
    where: { serverId },
    select: { pluginId: true },
  });
  const installed = new Set(rows.map((row) => row.pluginId));
  const failed: string[] = [];

  for (const plugin of plugins) {
    if (installed.has(plugin.pluginId)) continue;
    if (only && !only.has(plugin.pluginId)) continue;
    try {
      const resolved = await resolveSnapshotPlugin(actor, plugin);
      await installVersion(
        actor,
        serverId,
        resolved,
        "server.plugins.install",
        {
          slug: plugin.slug,
          version: plugin.version,
          source: "snapshot",
          capabilities: resolved.capabilities,
        },
      );
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : getErrorMessage(error);
      failed.push(`${plugin.slug} (${reason})`);
    }
  }

  if (failed.length > 0) {
    warnings.push({
      text: "Plugins that could not be installed",
      items: failed,
    });
  }
}

async function restorePlugins(
  actor: Actor,
  serverId: string,
  plugins: ServerSnapshotData["plugins"],
  warnings: Warning[],
  only?: Set<string>,
): Promise<void> {
  const db = getClient();
  await installMissingPlugins(actor, serverId, plugins, warnings, only);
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
  const disabled: string[] = [];

  for (const row of rows) {
    if (only && !only.has(row.pluginId)) continue;
    const plugin = wanted.get(row.pluginId);
    // Plugins installed after the snapshot are turned off, not uninstalled
    if (!plugin) {
      if (row.enabled) {
        await db.serverPlugins.update({
          where: { serverId_pluginId: { serverId, pluginId: row.pluginId } },
          data: { enabled: false },
        });
        disabled.push(row.plugin.name);
      }
      continue;
    }

    const data: Prisma.ServerPluginsUpdateInput = { enabled: plugin.enabled };
    if (plugin.enabled && row.version?.yanked) {
      data.enabled = false;
      warnings.push({
        text: `${plugin.slug}'s installed version was withdrawn and stays disabled`,
      });
    }
    const schema = storedManifest(row.version?.manifest)?.configSchema;
    if (plugin.config && schema) {
      const result = validatePluginConfig(schema, plugin.config);
      if (result.success) data.config = plugin.config as Prisma.InputJsonValue;
      else
        warnings.push({
          text: `${plugin.slug}'s settings don't fit the installed version and were kept`,
        });
    } else if (plugin.config) {
      data.config = plugin.config as Prisma.InputJsonValue;
    }
    await db.serverPlugins.update({
      where: { serverId_pluginId: { serverId, pluginId: row.pluginId } },
      data,
    });
    restored.push(plugin.slug);
  }

  if (disabled.length > 0) {
    warnings.push({
      text: "Plugins disabled because they are not in the snapshot",
      items: disabled,
    });
  }

  await publishServerEvent({ type: "server.plugins.updated", serverId });
  await logAudit(actor.userId, serverId, "server.plugins.restore", {
    slugs: restored,
  });
}

// A restore warning; lists stay separate so the audit entry can shorten them
export interface Warning {
  text: string;
  items?: string[];
  hint?: string;
}

function formatWarning(
  { text, items, hint }: Warning,
  shown = items?.length ?? 0,
): string {
  let out = text;
  if (items && items.length > 0) {
    const list = items.slice(0, shown).join(", ");
    const rest = items.length - shown;
    out += `: ${rest > 0 ? `${list} and ${rest} more` : list}`;
  }
  return hint ? `${out}. ${hint}` : out;
}

// Fits warnings into the audit log: hints go, the biggest lists shrink, then trailing warnings go
export function summarizeWarnings(warnings: Warning[]): string | undefined {
  if (warnings.length === 0) return undefined;
  const shown = warnings.map((warning) => warning.items?.length ?? 0);
  const render = (count: number) => {
    const parts = warnings
      .slice(0, count)
      .map((warning, i) =>
        formatWarning({ ...warning, hint: undefined }, shown[i]),
      );
    const dropped = warnings.length - count;
    if (dropped > 0)
      parts.push(`${dropped} more warning${dropped === 1 ? "" : "s"}`);
    return parts.join("; ");
  };

  let text = render(warnings.length);
  while (text.length > MAX_AUDIT_ERROR_LENGTH) {
    // Shrink the biggest list first: a few names out of many lose the least
    const size = (i: number) => warnings[i].items?.length ?? 0;
    let target = -1;
    shown.forEach((count, i) => {
      if (count > 1 && (target < 0 || size(i) > size(target))) target = i;
    });
    if (target < 0) break;
    shown[target]--;
    text = render(warnings.length);
  }
  for (
    let count = warnings.length - 1;
    count >= 1 && text.length > MAX_AUDIT_ERROR_LENGTH;
    count--
  ) {
    text = render(count);
  }
  return text;
}

// Maps before the mode, so a mode switch jumps to the snapshot's first map
const APPLY_ORDER: SnapshotSection[] = ["server", "maps", "game", "plugins"];

async function applySections(
  actor: Actor,
  serverId: string,
  data: ServerSnapshotData,
  sections: SnapshotSection[],
  selection: SnapshotSelection = {},
  sourceId?: string,
): Promise<{ warnings: Warning[]; results: SnapshotSectionResult[] }> {
  requirePermission(actor, serverPermissions.admin, serverId);

  const pick = <T>(record: Record<string, T>, keys?: string[]) =>
    keys
      ? Object.fromEntries(
          Object.entries(record).filter(([key]) => keys.includes(key)),
        )
      : record;
  const game = selection.game;
  const plugins = selection.plugins ? new Set(selection.plugins) : undefined;
  const steps: Record<SnapshotSection, (warnings: Warning[]) => Promise<void>> =
    {
      server: () =>
        restoreServerSettings(
          actor,
          serverId,
          pick(data.server, selection.server),
        ),
      game: (w) =>
        restoreGame(
          actor,
          serverId,
          { ...data.game, settings: pick(data.game.settings, game?.settings) },
          w,
          game ? !game.script : false,
          sourceId,
        ),
      maps: (w) =>
        restoreMaps(actor, serverId, data.maps, w, selection.maps, sourceId),
      plugins: (w) => restorePlugins(actor, serverId, data.plugins, w, plugins),
    };
  const offline: string[] = [];
  const failures: Warning[] = [];
  const warnings: Warning[] = [];
  const results: SnapshotSectionResult[] = [];
  for (const section of APPLY_ORDER) {
    if (!sections.includes(section)) continue;
    const own: Warning[] = [];
    try {
      await steps[section](own);
      warnings.push(...own);
      results.push({
        section,
        status: own.length > 0 ? "warning" : "done",
        messages: own.map((warning) => formatWarning(warning)),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "ServerNotConnected") {
        // The offline summary already explains the connection errors
        warnings.push(
          ...own.filter((warning) => !/not connected/i.test(warning.text)),
        );
        offline.push(SNAPSHOT_SECTION_LABELS[section]);
        results.push({
          section,
          status: "offline",
          messages: ["The server is not connected"],
        });
      } else {
        warnings.push(...own);
        const message = getErrorMessage(error);
        failures.push({
          text: `${SNAPSHOT_SECTION_LABELS[section]} could not be restored: ${message}`,
        });
        results.push({ section, status: "failed", messages: [message] });
      }
    }
  }
  // Connection problems first: they explain why whole sections are missing
  const summary: Warning[] =
    offline.length > 0
      ? [
          {
            text: "The server is not connected, so these were not restored",
            items: offline,
            hint: "Connect it and try again.",
          },
        ]
      : [];
  return { warnings: [...summary, ...failures, ...warnings], results };
}

// Renewed while the apply runs, so a crashed host blocks the next apply only briefly
const APPLY_LOCK_MS = 2 * 60_000;
const APPLY_LOCK_RENEW_MS = 30_000;
const RENEW_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`;
const RELEASE_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

// One snapshot apply per server at a time, across web hosts; interleaved applies mix both states
async function withApplyLock<T>(
  serverId: string,
  run: () => Promise<T>,
): Promise<T> {
  const redis = await getRedisClient();
  const key = getKeySnapshotApply(serverId);
  const token = randomUUID();
  if ((await redis.set(key, token, "PX", APPLY_LOCK_MS, "NX")) !== "OK") {
    throw new ServerError(
      "A snapshot is already being applied to this server. Try again when it finishes.",
      "SnapshotApplyBusy",
    );
  }
  const renew = setInterval(() => {
    void redis
      .eval(RENEW_LOCK, 1, key, token, APPLY_LOCK_MS)
      .catch(() => undefined);
  }, APPLY_LOCK_RENEW_MS);
  try {
    return await run();
  } finally {
    clearInterval(renew);
    await redis
      .eval(RELEASE_LOCK, 1, key, token)
      .catch((error) =>
        getLogger(serverId).warn(
          { err: error },
          "Could not release the snapshot apply lock",
        ),
      );
  }
}

// Applies the chosen sections of a snapshot to a server and returns what could not be restored
export async function applySnapshotData(
  actor: Actor,
  serverId: string,
  data: ServerSnapshotData,
  sections: SnapshotSection[],
  selection: SnapshotSelection = {},
): Promise<string[]> {
  requirePermission(actor, serverPermissions.admin, serverId);
  const { warnings } = await withApplyLock(serverId, () =>
    applySections(actor, serverId, data, sections, selection),
  );
  return warnings.map((warning) => formatWarning(warning));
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

  const { warnings } = await withApplyLock(serverId, async () => {
    await autoSnapshot(
      serverId,
      actor.userId,
      "server.snapshots.restore",
      true,
    );
    return applySections(actor, serverId, snapshot.data, sections);
  });
  await logAudit(
    actor.userId,
    serverId,
    "server.snapshots.restore",
    { id: snapshot.id, name: snapshot.name, sections },
    summarizeWarnings(warnings),
  );
  return { warnings: warnings.map((warning) => formatWarning(warning)) };
}

export async function cloneSnapshotAs(
  actor: Actor,
  serverId: string,
  snapshotId: string,
  targetServerId: string,
  sections: SnapshotSection[],
  selection: SnapshotSelection = {},
): Promise<{ warnings: string[]; results: SnapshotSectionResult[] }> {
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

  const { warnings, results } = await withApplyLock(
    targetServerId,
    async () => {
      await autoSnapshot(
        targetServerId,
        actor.userId,
        "server.snapshots.clone",
        true,
      );
      return applySections(
        actor,
        targetServerId,
        snapshot.data,
        sections,
        selection,
        serverId,
      );
    },
  );
  const details = {
    id: snapshot.id,
    name: snapshot.name,
    sourceServerId: serverId,
    targetServerId,
    sections,
  };
  const error = summarizeWarnings(warnings);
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
  return {
    warnings: warnings.map((warning) => formatWarning(warning)),
    results,
  };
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
