import {
  assertServerExists,
  captureSnapshotData,
  findSnapshot,
} from "@/actions/database/server-only/snapshots";
import { doServerActionWithAuth } from "@/lib/actions";
import { redactSecrets } from "@/lib/audit-redact";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { storedManifest } from "@/services/plugins";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  diffSnapshots,
  secretKeys,
  type SnapshotDiff,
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
  return doServerActionWithAuth(admin(serverId), async () => {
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
  });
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
  serverId: string,
  diff: SnapshotDiff,
): Promise<SnapshotDiff> {
  const rows = await getClient().serverPlugins.findMany({
    where: { serverId },
    select: { pluginId: true, version: { select: { manifest: true } } },
  });
  const secrets = new Map(
    rows.map((row) => {
      const schema = storedManifest(row.version?.manifest)?.configSchema;
      return [row.pluginId, new Set(schema ? secretKeys(schema) : [])];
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
  return doServerActionWithAuth(admin(serverId), async () => {
    if (fromId === toId)
      throw new ServerError(
        "Choose two different snapshots",
        "ValidationError",
      );
    await assertServerExists(serverId);
    const [from, to] = await Promise.all([
      loadSide(serverId, fromId),
      loadSide(serverId, toId),
    ]);
    return {
      diff: await redactDiff(serverId, diffSnapshots(from.data, to.data)),
      from: { id: from.id, name: from.name },
      to: { id: to.id, name: to.name },
    };
  });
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
