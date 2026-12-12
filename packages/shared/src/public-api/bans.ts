import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, pageOf, paginationQuery, resourceId } from "./schemas";

// Shared ban lists of groups (#407); per-server bans live under /servers/{serverId}/bans

const groupParams = z.object({ groupId: resourceId });
const banParams = groupParams.extend({ banId: resourceId });

export const GroupBanSchema = z
  .object({
    id: resourceId,
    login: z.string(),
    nickName: z.string(),
    reason: z.string(),
    expiresAt: z.iso.datetime().nullable().meta({
      description: "Null for a permanent ban",
    }),
    createdAt: z.iso.datetime(),
    bannedBy: z
      .object({ id: resourceId, login: z.string(), nickName: z.string() })
      .nullable(),
  })
  .meta({ id: "GroupBan" });

const ACCESS =
  "For group moderators and admins. A group key reaches its own group only; server keys never reach groups.";

export const listGroupBans = defineEndpoint({
  id: "listGroupBans",
  method: "get",
  path: "/groups/{groupId}/bans",
  scope: "bans:read",
  tag: "Group bans",
  summary: "List a group's shared bans",
  description: `Bans apply on every server of the group. Expired bans are included until they are removed. ${ACCESS}`,
  params: groupParams,
  query: paginationQuery.extend({
    q: z.string().trim().max(100).optional().meta({
      description: "Case-insensitive match on login, nickname or reason",
    }),
  }),
  status: 200,
  response: pageOf(GroupBanSchema),
});

export const addGroupBan = defineEndpoint({
  id: "addGroupBan",
  method: "post",
  path: "/groups/{groupId}/bans",
  scope: "bans:write",
  tag: "Group bans",
  summary: "Ban a player on every server of a group",
  description: `Banning a player who is already banned replaces the reason and expiry. Connected players are checked right away. ${ACCESS}`,
  params: groupParams,
  body: z.object({
    login: z.string().trim().min(1).max(100).meta({
      description: "Trackmania login or account ID",
    }),
    nickName: z.string().trim().max(191).optional(),
    reason: z.string().trim().max(255).default(""),
    expiresAt: z.iso.datetime().nullable().default(null).meta({
      description: "Must be in the future; null bans permanently",
    }),
  }),
  status: 201,
  response: dataOf(GroupBanSchema),
});

export const removeGroupBan = defineEndpoint({
  id: "removeGroupBan",
  method: "delete",
  path: "/groups/{groupId}/bans/{banId}",
  scope: "bans:write",
  tag: "Group bans",
  summary: "Lift a shared ban",
  description: ACCESS,
  params: banParams,
  status: 204,
});

export const banEndpoints = [
  listGroupBans,
  addGroupBan,
  removeGroupBan,
] as const;

export type ApiGroupBan = z.input<typeof GroupBanSchema>;
