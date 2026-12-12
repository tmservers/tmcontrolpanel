import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import { type GroupBan, groupBanSelect } from "@/services/database/group-bans";
import { ServerError } from "@/types/responses";
import "server-only";
import slugid from "slugid";
import { z } from "zod";
import { withAudit } from "./audit-logs";

// Actor-based shared ban writes behind both the panel actions and the public API

// Group admins and moderators; panel admins pass every check
export const GROUP_BANS = ["groups:id:admin", "groups:id:moderator"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A Trackmania login, or an account ID that is turned into one
const login = z
  .string()
  .trim()
  .transform((value) => (UUID.test(value) ? slugid.encode(value) : value))
  .pipe(z.string().regex(/^[A-Za-z0-9_-]{22}$/, "Not a valid login"));

export const groupBanInput = z.object({
  login,
  nickName: z.string().trim().max(191).default(""),
  reason: z.string().trim().max(255).default(""),
  expiresAt: z.coerce.date().nullable().default(null),
});

export type GroupBanInput = z.input<typeof groupBanInput>;

export async function requireLiveGroup(groupId: string): Promise<void> {
  const group = await getClient().groups.findFirst({
    where: { id: groupId, deletedAt: null },
    select: { id: true },
  });
  if (!group) throw new ServerError("Group not found", "NotFound");
}

// Asks the owning workers to check the connected players of every server in the group
export async function notifyGroupServers(groupId: string): Promise<void> {
  const servers = await getClient().groupServers.findMany({
    where: { groupId, server: { deletedAt: null } },
    select: { serverId: true },
  });
  const results = await Promise.allSettled(
    servers.map(({ serverId }) =>
      publishServerEvent({ type: "server.bans.updated", serverId }),
    ),
  );
  if (results.some((r) => r.status === "rejected")) {
    // The ban is stored; players are still kicked when they next join
    logger.warn({ groupId }, "Could not notify every server of a ban change");
  }
}

async function knownNickName(login: string): Promise<string> {
  const user = await getClient().users.findUnique({
    where: { login },
    select: { nickName: true },
  });
  return user?.nickName ?? "";
}

// Bans a player on every server of the group; banning again replaces reason and expiry
export async function addGroupBanAs(
  actor: Actor,
  groupId: string,
  input: GroupBanInput,
): Promise<GroupBan> {
  requirePermission(actor, GROUP_BANS, groupId);
  const parsed = groupBanInput.safeParse(input);
  if (!parsed.success) {
    throw new ServerError(
      parsed.error.issues.map((i) => i.message).join("; "),
      "ValidationError",
    );
  }
  const ban = parsed.data;
  if (ban.expiresAt && ban.expiresAt.getTime() <= Date.now()) {
    throw new ServerError("Expiry must be in the future", "ValidationError");
  }
  await requireLiveGroup(groupId);
  const nickName = ban.nickName || (await knownNickName(ban.login));
  const data = {
    nickName,
    reason: ban.reason,
    expiresAt: ban.expiresAt,
    bannedById: actor.userId,
  };

  const saved = await withAudit(
    (tx) =>
      tx.groupBans.upsert({
        where: { groupId_login: { groupId, login: ban.login } },
        create: { groupId, login: ban.login, ...data },
        update: data,
        select: groupBanSelect,
      }),
    () => [
      actor.userId,
      groupId,
      "group.bans.add",
      {
        login: ban.login,
        reason: ban.reason,
        expiresAt: ban.expiresAt?.toISOString() ?? null,
      },
    ],
  );
  await notifyGroupServers(groupId);
  return saved;
}

export async function removeGroupBanAs(
  actor: Actor,
  groupId: string,
  banId: string,
): Promise<void> {
  requirePermission(actor, GROUP_BANS, groupId);
  await withAudit(
    async (tx) => {
      // Scoped to the group, so an ID from another group is not found
      const existing = await tx.groupBans.findFirst({
        where: { id: banId, groupId, group: { deletedAt: null } },
        select: { login: true },
      });
      if (!existing) throw new ServerError("Ban not found", "NotFound");
      await tx.groupBans.delete({ where: { id: banId } });
      return existing;
    },
    (removed) => [
      actor.userId,
      groupId,
      "group.bans.remove",
      { login: removed.login },
    ],
  );
}
