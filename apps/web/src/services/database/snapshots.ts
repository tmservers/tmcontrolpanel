import {
  assertServerExists,
  captureSnapshotData,
  captureSnapshotPlugins,
  findSnapshot,
} from "@/actions/database/server-only/snapshots";
import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession, requirePermission, type Actor } from "@/lib/actor";
import { redactSecrets } from "@/lib/audit-redact";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { storedManifest } from "@/services/plugins";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  diffSnapshots,
  secretKeys,
  serverPermissions,
  SNAPSHOT_DATA_VERSION,
  type ServerSnapshotData,
  type SnapshotDiff,
  type SnapshotPlugin,
  type SnapshotTrigger,
  type SnapshotValueChange,
} from "@tmcontrolpanel/shared";
import "server-only";

const admin = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

// Compare against the server's live configuration instead of a saved snapshot
export const CURRENT_SNAPSHOT = "current";

export interface ServerSnapshotSummary {
  id: string;
  name: string;
  trigger: SnapshotTrigger;
  reason: string | null;
  createdAt: Date;
  createdBy: string | null;
}

export async function getServerSnapshots(
  serverId: string,
): Promise<ServerResponse<ServerSnapshotSummary[]>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(admin(serverId), (session) =>
    getServerSnapshotsAs(actorFromSession(session), serverId),
  );
}

export async function getServerSnapshotsAs(
  actor: Actor,
  serverId: string,
): Promise<ServerSnapshotSummary[]> {
  assertResourceId(serverId);
  requirePermission(actor, serverPermissions.admin, serverId);
  await assertServerExists(serverId);
  const rows = await getClient().serverSnapshots.findMany({
    where: { serverId, deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      trigger: true,
      reason: true,
      createdAt: true,
      createdBy: { select: { nickName: true, login: true } },
    },
  });
  return rows.map((row) => ({
    ...row,
    trigger: row.trigger as SnapshotTrigger,
    createdBy: row.createdBy
      ? row.createdBy.nickName || row.createdBy.login
      : null,
  }));
}

export interface SnapshotDiffResult {
  diff: SnapshotDiff;
  from: { id: string; name: string };
  to: { id: string; name: string };
}

const REDACTED = "[redacted]";

function redactChange(
  change: SnapshotValueChange,
  secret: boolean,
): SnapshotValueChange {
  const hide = (value: unknown) =>
    value === null || value === "" ? value : REDACTED;
  if (secret)
    return {
      ...change,
      before: hide(change.before),
      after: hide(change.after),
    };
  // Secret-looking keys, at any depth of the value too
  const [before, after] = [change.before, change.after].map(
    (value) => redactSecrets({ [change.key]: value })[change.key],
  );
  return { ...change, before, after };
}

// Secret values never leave the server; a diff only says that they changed
async function redactDiff(
  serverIds: string[],
  diff: SnapshotDiff,
): Promise<SnapshotDiff> {
  const rows = await getClient().serverPlugins.findMany({
    where: { serverId: { in: serverIds } },
    select: { pluginId: true, version: { select: { manifest: true } } },
  });
  const secrets = new Map(
    rows.map((row) => {
      const schema = storedManifest(row.version?.manifest)?.configSchema;
      return [row.pluginId, new Set(schema ? secretKeys(schema) : [])] as const;
    }),
  );
  return {
    ...diff,
    server: diff.server.map((change) => redactChange(change, false)),
    game: diff.game.map((change) => redactChange(change, false)),
    plugins: diff.plugins.map((plugin) => ({
      ...plugin,
      changes: plugin.changes.map((change) =>
        redactChange(
          change,
          change.key.startsWith("config.") &&
            !!secrets.get(plugin.pluginId)?.has(change.key.slice(7)),
        ),
      ),
    })),
  };
}

async function loadSide(serverId: string, id: string) {
  if (id === CURRENT_SNAPSHOT) {
    const data = await captureSnapshotData(serverId).catch((error) => {
      throw new ServerError(
        `Could not read the server's configuration: ${getErrorMessage(error)}`,
        "SnapshotCaptureError",
      );
    });
    return { id, name: "Current configuration", data };
  }
  assertResourceId(id);
  return findSnapshot(serverId, id);
}

// What changes when going from snapshot `fromId` to `toId`; either may be "current"
export async function getServerSnapshotDiff(
  serverId: string,
  fromId: string,
  toId: string,
): Promise<ServerResponse<SnapshotDiffResult>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(admin(serverId), (session) =>
    getServerSnapshotDiffAs(actorFromSession(session), serverId, fromId, toId),
  );
}

export async function getServerSnapshotDiffAs(
  actor: Actor,
  serverId: string,
  fromId: string,
  toId: string,
): Promise<SnapshotDiffResult> {
  assertResourceId(serverId);
  requirePermission(actor, serverPermissions.admin, serverId);
  if (fromId === toId)
    throw new ServerError("Choose two different snapshots", "ValidationError");
  await assertServerExists(serverId);
  const [from, to] = await Promise.all([
    loadSide(serverId, fromId),
    loadSide(serverId, toId),
  ]);
  return {
    diff: await redactDiff([serverId], diffSnapshots(from.data, to.data)),
    from: { id: from.id, name: from.name },
    to: { id: to.id, name: to.name },
  };
}

// Other servers the user may clone a snapshot onto
export async function getSnapshotCloneTargets(
  serverId: string,
): Promise<ServerResponse<{ id: string; name: string }[]>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(admin(serverId), async (session) => {
    const servers = await getClient().servers.findMany({
      where: { deletedAt: null, id: { not: serverId } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return servers.filter((server) =>
      hasPermissionSync(session, admin(server.id)),
    );
  });
}

export interface ClonePluginPlan {
  pluginId: string;
  slug: string;
  // Existing plugins keep their version; only on/off and settings follow the snapshot
  action: "install" | "change" | "disable" | "unchanged";
  enabledBefore: boolean | null;
  enabledAfter: boolean;
  targetVersion: string | null;
  snapshotVersion: string | null;
  // Names only, so secret values never reach the browser
  changedSettings: string[];
}

export interface SnapshotClonePreview {
  snapshot: { id: string; name: string };
  target: {
    id: string;
    name: string;
    connected: boolean;
    error: string | null;
  };
  contents: {
    serverSettings: number;
    script: string;
    modeSettings: number;
    maps: number;
    plugins: number;
  };
  // What changes on the target per part; null while the target is offline
  diff: Omit<SnapshotDiff, "plugins"> | null;
  plugins: ClonePluginPlan[];
}

function emptyData(plugins: SnapshotPlugin[]): ServerSnapshotData {
  return {
    version: SNAPSHOT_DATA_VERSION,
    server: {},
    game: { script: "", settings: {} },
    maps: [],
    plugins,
  };
}

function planPlugins(
  current: SnapshotPlugin[],
  wanted: SnapshotPlugin[],
): ClonePluginPlan[] {
  const changes = new Map(
    diffSnapshots(emptyData(current), emptyData(wanted)).plugins.map((p) => [
      p.pluginId,
      p,
    ]),
  );
  const onTarget = new Map(current.map((plugin) => [plugin.pluginId, plugin]));
  const plans: ClonePluginPlan[] = wanted.map((plugin) => {
    const existing = onTarget.get(plugin.pluginId);
    const changedSettings = (changes.get(plugin.pluginId)?.changes ?? [])
      .filter((change) => change.key.startsWith("config."))
      .map((change) => change.key.slice("config.".length));
    const toggled = !!existing && existing.enabled !== plugin.enabled;
    return {
      pluginId: plugin.pluginId,
      slug: plugin.slug,
      action: !existing
        ? "install"
        : toggled || changedSettings.length > 0
          ? "change"
          : "unchanged",
      enabledBefore: existing?.enabled ?? null,
      enabledAfter: plugin.enabled,
      targetVersion: existing?.version ?? null,
      snapshotVersion: plugin.version,
      changedSettings,
    };
  });
  const inSnapshot = new Set(wanted.map((plugin) => plugin.pluginId));
  for (const plugin of current) {
    if (inSnapshot.has(plugin.pluginId)) continue;
    plans.push({
      pluginId: plugin.pluginId,
      slug: plugin.slug,
      action: plugin.enabled ? "disable" : "unchanged",
      enabledBefore: plugin.enabled,
      enabledAfter: false,
      targetVersion: plugin.version,
      snapshotVersion: null,
      changedSettings: [],
    });
  }
  return plans;
}

// What cloning a snapshot would change on another server, part by part
export async function getSnapshotClonePreview(
  serverId: string,
  snapshotId: string,
  targetId: string,
): Promise<ServerResponse<SnapshotClonePreview>> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  assertResourceId(targetId);
  return doServerActionWithAuth(admin(serverId), async (session) => {
    if (!hasPermissionSync(session, admin(targetId))) {
      throw new ServerError(
        "You are not an admin of the target server",
        "Unauthorized",
      );
    }
    if (serverId === targetId) {
      throw new ServerError(
        "Use restore to apply a snapshot to its own server",
        "ValidationError",
      );
    }
    const snapshot = await findSnapshot(serverId, snapshotId);
    const target = await getClient().servers.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!target) throw new ServerError("Server not found", "NotFound");

    let current: ServerSnapshotData | null = null;
    let error: string | null = null;
    try {
      current = await captureSnapshotData(targetId);
    } catch (captureError) {
      error = getErrorMessage(captureError);
    }
    const targetPlugins =
      current?.plugins ?? (await captureSnapshotPlugins(targetId));
    const { data } = snapshot;
    let diff: SnapshotClonePreview["diff"] = null;
    if (current) {
      const { plugins: _plugins, ...rest } = await redactDiff(
        [serverId, targetId],
        diffSnapshots(current, data),
      );
      diff = rest;
    }

    return {
      snapshot: { id: snapshot.id, name: snapshot.name },
      target: { ...target, connected: !!current, error },
      contents: {
        serverSettings: Object.keys(data.server).length,
        script: data.game.script,
        modeSettings: Object.keys(data.game.settings).length,
        maps: data.maps.length,
        plugins: data.plugins.length,
      },
      diff,
      plugins: planPlugins(targetPlugins, data.plugins),
    };
  });
}

export interface ServerSnapshotDetail extends ServerSnapshotSummary {
  data: ServerSnapshotData;
}

// Secret plugin settings, by the plugin's own schema and by secret-looking names
async function redactSnapshotData(
  data: ServerSnapshotData,
): Promise<ServerSnapshotData> {
  const versions = await getClient().pluginVersions.findMany({
    where: {
      OR: data.plugins
        .filter((plugin) => plugin.version)
        .map((plugin) => ({
          pluginId: plugin.pluginId,
          version: plugin.version!,
        })),
    },
    select: { pluginId: true, manifest: true },
  });
  const secrets = new Map(
    versions.map((row) => {
      const schema = storedManifest(row.manifest)?.configSchema;
      return [row.pluginId, new Set(schema ? secretKeys(schema) : [])] as const;
    }),
  );
  return {
    ...data,
    server: redactSecrets(data.server),
    plugins: data.plugins.map((plugin) => {
      if (!plugin.config) return plugin;
      const secret = secrets.get(plugin.pluginId);
      const config = Object.fromEntries(
        Object.entries(plugin.config).map(([key, value]) => [
          key,
          secret?.has(key) && value !== null && value !== "" ? REDACTED : value,
        ]),
      );
      return { ...plugin, config: redactSecrets(config) };
    }),
  };
}

// One snapshot with its contents, secrets redacted
export async function getServerSnapshot(
  serverId: string,
  snapshotId: string,
): Promise<ServerResponse<ServerSnapshotDetail>> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  return doServerActionWithAuth(admin(serverId), (session) =>
    getServerSnapshotAs(actorFromSession(session), serverId, snapshotId),
  );
}

export async function getServerSnapshotAs(
  actor: Actor,
  serverId: string,
  snapshotId: string,
): Promise<ServerSnapshotDetail> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  requirePermission(actor, serverPermissions.admin, serverId);
  const row = await getClient().serverSnapshots.findFirst({
    where: { id: snapshotId, serverId, deletedAt: null },
    select: {
      id: true,
      name: true,
      trigger: true,
      reason: true,
      createdAt: true,
      createdBy: { select: { nickName: true, login: true } },
    },
  });
  if (!row) throw new ServerError("Snapshot not found", "NotFound");
  const { data } = await findSnapshot(serverId, snapshotId);
  return {
    ...row,
    trigger: row.trigger as SnapshotTrigger,
    createdBy: row.createdBy
      ? row.createdBy.nickName || row.createdBy.login
      : null,
    data: await redactSnapshotData(data),
  };
}
