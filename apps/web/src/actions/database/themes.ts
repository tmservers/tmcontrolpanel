"use server";
import { assertResourceId } from "@/lib/resource-id";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { ServerError, ServerResponse } from "@/types/responses";
import { logAudit } from "./server-only/audit-logs";
import {
  groupServerIds,
  parseThemeInput,
  publishThemeChange,
  saveServerTheme,
} from "./server-only/themes";

// null removes the server's own theme, so it uses its group's or the default again
export async function updateServerTheme(
  serverId: string,
  theme: { preset: string } | null,
): Promise<ServerResponse> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    [`servers:${serverId}:admin`, `group:servers:${serverId}:admin`],
    (session) => saveServerTheme(session.user.id, serverId, theme),
  );
}

export async function updateGroupTheme(
  groupId: string,
  theme: { preset: string } | null,
): Promise<ServerResponse> {
  assertResourceId(groupId);
  return doServerActionWithAuth(
    ["groups:edit", `groups:${groupId}:admin`],
    async (session) => {
      const data = parseThemeInput(theme);
      const db = getClient();
      const { count } = await db.groups.updateMany({
        where: { id: groupId, deletedAt: null },
        data: { theme: data },
      });
      if (count === 0) throw new ServerError("Group not found", "NotFound");

      await logAudit(session.user.id, groupId, "group.theme.edit", { theme });
      await publishThemeChange(await groupServerIds(groupId));
    },
  );
}
