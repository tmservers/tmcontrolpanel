"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import {
  type GroupBan,
  groupBanRoles,
  groupBanSelect,
} from "@/services/database/group-bans";
import { ServerError, ServerResponse } from "@/types/responses";
import slugid from "slugid";
import { z } from "zod";
import { withAudit } from "./server-only/audit-logs";

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMPORT = 5000;

// A Trackmania login, or an account ID that is turned into one
const login = z
  .string()
  .trim()
  .transform((value) => (UUID.test(value) ? slugid.encode(value) : value))
  .pipe(z.string().regex(/^[A-Za-z0-9_-]{22}$/, "Not a valid login"));

const banInput = z.object({
  login,
  nickName: z.string().trim().max(191).default(""),
  reason: z.string().trim().max(255).default(""),
  expiresAt: z.coerce.date().nullable().default(null),
});

export type GroupBanInput = z.input<typeof banInput>;

const banFile = z.object({
  version: z.literal(1),
  bans: z.array(banInput).max(MAX_IMPORT),
});

async function requireGroup(groupId: string): Promise<void> {
  const group = await getClient().groups.findFirst({
    where: { id: groupId, deletedAt: null },
    select: { id: true },
  });
  if (!group) throw new ServerError("Group not found", "NotFound");
}

// Asks the owning workers to check the connected players of every server in the group
async function notifyGroupServers(groupId: string): Promise<void> {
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
export async function addGroupBan(
  groupId: string,
  input: GroupBanInput,
): Promise<ServerResponse<GroupBan>> {
  const id = resourceId.parse(groupId);
  return doServerActionWithAuth(groupBanRoles(id), async (session) => {
    const ban = banInput.parse(input);
    if (ban.expiresAt && ban.expiresAt.getTime() <= Date.now()) {
      throw new ServerError("Expiry must be in the future", "ValidationError");
    }
    await requireGroup(id);
    const nickName = ban.nickName || (await knownNickName(ban.login));
    const data = {
      nickName,
      reason: ban.reason,
      expiresAt: ban.expiresAt,
      bannedById: session.user.id,
    };

    const saved = await withAudit(
      (tx) =>
        tx.groupBans.upsert({
          where: { groupId_login: { groupId: id, login: ban.login } },
          create: { groupId: id, login: ban.login, ...data },
          update: data,
          select: groupBanSelect,
        }),
      () => [
        session.user.id,
        id,
        "group.bans.add",
        {
          login: ban.login,
          reason: ban.reason,
          expiresAt: ban.expiresAt?.toISOString() ?? null,
        },
      ],
    );
    await notifyGroupServers(id);
    return saved;
  });
}

export async function removeGroupBan(
  groupId: string,
  banId: string,
): Promise<ServerResponse> {
  const id = resourceId.parse(groupId);
  const ban = resourceId.parse(banId);
  return doServerActionWithAuth(groupBanRoles(id), async (session) => {
    await withAudit(
      async (tx) => {
        // Scoped to the group, so an ID from another group is not found
        const existing = await tx.groupBans.findFirst({
          where: { id: ban, groupId: id },
          select: { login: true },
        });
        if (!existing) throw new ServerError("Ban not found", "NotFound");
        await tx.groupBans.delete({ where: { id: ban } });
        return existing;
      },
      (removed) => [
        session.user.id,
        id,
        "group.bans.remove",
        { login: removed.login },
      ],
    );
  });
}

// Imports a shared list; bans for players already banned in the group are left as they are
export async function importGroupBans(
  groupId: string,
  fileContent: string,
): Promise<ServerResponse<{ added: number; skipped: number }>> {
  const id = resourceId.parse(groupId);
  return doServerActionWithAuth(groupBanRoles(id), async (session) => {
    let raw: unknown;
    try {
      raw = JSON.parse(fileContent);
    } catch {
      throw new ServerError("The file is not valid JSON", "ValidationError");
    }
    const parsed = banFile.safeParse(raw);
    if (!parsed.success) {
      throw new ServerError(
        `Not a valid ban list: ${parsed.error.issues[0]?.message ?? "unknown error"}`,
        "ValidationError",
      );
    }
    await requireGroup(id);

    const now = Date.now();
    const unique = new Map(
      parsed.data.bans
        .filter((b) => !b.expiresAt || b.expiresAt.getTime() > now)
        .map((b) => [b.login, b]),
    );
    const bans = [...unique.values()];

    const added = await withAudit(
      async (tx) => {
        const { count } = await tx.groupBans.createMany({
          data: bans.map((b) => ({
            groupId: id,
            login: b.login,
            nickName: b.nickName,
            reason: b.reason,
            expiresAt: b.expiresAt,
            bannedById: session.user.id,
          })),
          skipDuplicates: true,
        });
        return count;
      },
      (count) => [
        session.user.id,
        id,
        "group.bans.import",
        { added: count, total: parsed.data.bans.length },
      ],
    );
    if (added > 0) await notifyGroupServers(id);
    return { added, skipped: parsed.data.bans.length - added };
  });
}
