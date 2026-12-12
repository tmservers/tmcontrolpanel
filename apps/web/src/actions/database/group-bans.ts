"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { type GroupBan, groupBanRoles } from "@/services/database/group-bans";
import { ServerError, ServerResponse } from "@/types/responses";
import { z } from "zod";
import { withAudit } from "./server-only/audit-logs";
import {
  addGroupBanAs,
  type GroupBanInput,
  groupBanInput,
  notifyGroupServers,
  removeGroupBanAs,
  requireLiveGroup,
} from "./server-only/group-bans";

export type { GroupBanInput };

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const MAX_IMPORT = 5000;

const banFile = z.object({
  version: z.literal(1),
  bans: z.array(groupBanInput).max(MAX_IMPORT),
});

// Bans a player on every server of the group; banning again replaces reason and expiry
export async function addGroupBan(
  groupId: string,
  input: GroupBanInput,
): Promise<ServerResponse<GroupBan>> {
  const id = resourceId.parse(groupId);
  return doServerActionWithAuth(groupBanRoles(id), (session) =>
    addGroupBanAs(actorFromSession(session), id, input),
  );
}

export async function removeGroupBan(
  groupId: string,
  banId: string,
): Promise<ServerResponse> {
  const id = resourceId.parse(groupId);
  const ban = resourceId.parse(banId);
  return doServerActionWithAuth(groupBanRoles(id), (session) =>
    removeGroupBanAs(actorFromSession(session), id, ban),
  );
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
    await requireLiveGroup(id);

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
