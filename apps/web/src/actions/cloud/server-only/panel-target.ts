import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import {
  getKeyHetznerRecentlyCreatedServers,
  getRedisClient,
} from "@/lib/redis";
import { encryptServerPassword } from "@/lib/server-credentials";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { HetznerServerCache } from "@/types/api/hetzner/servers";
import { ServerError } from "@/types/responses";
import { Session } from "next-auth";
import "server-only";
import { logAudit } from "../../database/server-only/audit-logs";
import { linkProvisionedController } from "./controllers";

export interface PanelTarget {
  createServer?: boolean;
  updateServer?: boolean;
  serverId?: string;
  groupId?: string;
  newGroup?: boolean;
}

// Links a freshly provisioned stack to the panel: a new server, an updated one, or the
// recently-created list the add-server dialog offers. Never throws; the machine exists regardless.
export async function savePanelServer(
  session: Session,
  target: PanelTarget,
  stack: HetznerServerCache,
  controller: { serverNumber: number; type: string | undefined },
): Promise<{ panelServerId?: string; panelServerError?: string }> {
  const connection = {
    name: stack.name,
    host: stack.ip || "",
    port: stack.port,
    user: "SuperAdmin",
    password: encryptServerPassword(stack.password),
    filemanagerUrl: `http://${stack.ip}:${stack.fm_port}`,
    filemanagerPassword: encryptServerPassword(stack.filemanagerPassword),
  };
  const linkController = (serverId: string) =>
    linkProvisionedController(
      serverId,
      {
        projectId: stack.projectId,
        machineId: String(stack.id),
        serverNumber: controller.serverNumber,
      },
      controller.type,
    );
  try {
    const db = getClient();
    if (target.createServer) {
      const server = await db.servers.create({
        data: {
          ...connection,
          description: "",
          userServers: { create: [{ userId: session.user.id, role: "Admin" }] },
        },
      });
      await linkController(server.id);
      await publishServerEvent({ type: "server.created", serverId: server.id });
      await addPanelServerToGroup(session, server, target);
      return { panelServerId: server.id };
    }
    if (target.updateServer && target.serverId) {
      const existing = await db.servers.findFirst({
        where: { id: target.serverId, deletedAt: null },
        select: { id: true },
      });
      if (!existing)
        throw new ServerError("Server not found", "ServerNotFound");
      await db.servers.update({ where: { id: existing.id }, data: connection });
      await linkController(existing.id);
      await publishServerEvent({
        type: "server.updated",
        serverId: existing.id,
      });
      return { panelServerId: existing.id };
    }
    const redis = await getRedisClient();
    const key = getKeyHetznerRecentlyCreatedServers(stack.projectId);
    await redis.lpush(key, JSON.stringify(stack));
    await redis.expire(key, 60 * 60 * 2);
    return {};
  } catch (error) {
    await logAudit(
      session.user.id,
      stack.projectId,
      "cloud.server.panel",
      { id: stack.id, target: { ...target } },
      getErrorMessage(error).slice(-100),
    );
    // Only our own messages are shown; database errors stay in the audit log
    return {
      panelServerError:
        error instanceof ServerError
          ? error.message
          : "The panel server could not be saved.",
    };
  }
}

// Drops a deleted machine's stacks from the add-server dialog's recently-created list
export async function forgetRecentlyCreated(
  projectId: string,
  machineId: string,
): Promise<void> {
  const redis = await getRedisClient();
  const key = getKeyHetznerRecentlyCreatedServers(projectId);
  const entries = await redis.lrange(key, 0, -1);
  const stale = entries.filter(
    (entry) => (JSON.parse(entry) as HetznerServerCache).id === machineId,
  );
  for (const entry of stale) await redis.lrem(key, 0, entry);
}

// Files a new panel server under the chosen group; quick setup (newGroup) falls back
// to a fresh group named after the server so it always shows in the sidebar
export async function addPanelServerToGroup(
  session: Session,
  server: { id: string; name: string },
  target: { groupId?: string; newGroup?: boolean },
) {
  const db = getClient();

  if (target.groupId) {
    await db.groups.update({
      where: { id: target.groupId },
      data: { groupServers: { create: [{ serverId: server.id }] } },
    });
    return;
  }

  if (target.newGroup !== true) return;

  const group = await db.groups.create({
    data: {
      name: server.name,
      description: "",
      groupServers: { create: [{ serverId: server.id }] },
      groupMembers: { create: [{ userId: session.user.id, role: "Admin" }] },
    },
  });
  await logAudit(session.user.id, group.id, "group.create", {
    name: group.name,
    groupServers: [server.id],
    source: "hetzner.quickSetup",
  });
}

// Checked before any paid cloud call: provisioning may only touch panel servers and groups
// the caller already administers
export async function authorizePanelTarget(
  session: Session,
  target: {
    createServer?: boolean;
    updateServer?: boolean;
    serverId?: string;
    groupId?: string;
  },
) {
  const db = getClient();

  if (target.createServer && target.groupId) {
    const group = await db.groups.findFirst({
      where: { id: target.groupId, deletedAt: null },
      select: { id: true },
    });
    if (
      !group ||
      !hasPermissionSync(
        session,
        ["groups:edit", "groups:id:admin"],
        target.groupId,
      )
    ) {
      throw new ServerError(
        "You can only add servers to groups you administer",
        "Unauthorized",
      );
    }
  }

  if (!target.createServer && target.updateServer && target.serverId) {
    const server = await db.servers.findFirst({
      where: { id: target.serverId, deletedAt: null },
      select: { id: true },
    });
    if (
      !server ||
      !hasPermissionSync(
        session,
        ["servers:edit", "servers:id:admin"],
        target.serverId,
      )
    ) {
      throw new ServerError(
        "You can only update servers you administer",
        "Unauthorized",
      );
    }
  }
}
