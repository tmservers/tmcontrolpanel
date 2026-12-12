import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, resourceId, serverParams } from "./schemas";

// Groups, group servers and group or server members (#407)

export const MEMBER_ROLES = ["Admin", "Moderator", "Member"] as const;
const memberRole = z.enum(MEMBER_ROLES);

const groupParams = z.object({ groupId: resourceId });
const groupServerParams = groupParams.extend({ serverId: resourceId });
const groupMemberParams = groupParams.extend({ userId: resourceId });
const serverMemberParams = serverParams.extend({ userId: resourceId });

export const GroupSchema = z
  .object({
    id: resourceId,
    name: z.string(),
    description: z.string(),
    public: z.boolean().meta({
      description:
        "Public groups make every panel user a Member of their servers",
    }),
    shareRecords: z.boolean(),
    memberCount: z.int(),
    role: memberRole.nullable().meta({
      description:
        "The caller's role in the group; null for panel-wide access without membership",
    }),
    canAdminister: z.boolean(),
    servers: z.array(z.object({ id: resourceId, name: z.string() })),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: "Group" });

export const MemberSchema = z
  .object({
    userId: resourceId,
    login: z.string(),
    nickName: z.string(),
    role: memberRole,
  })
  .meta({ id: "Member" });

const groupName = z.string().trim().min(1).max(255);
const groupDescription = z.string().max(2000);

const memberTarget = {
  userId: resourceId.optional().meta({
    description: "Panel user ID; give this or login",
  }),
  login: z.string().trim().min(1).max(100).optional().meta({
    description:
      "Trackmania login of a user who has signed in to the panel or was imported; give this or userId",
  }),
};
const addMemberBody = z
  .object({ ...memberTarget, role: memberRole.default("Member") })
  .refine((body) => !!body.userId !== !!body.login, {
    message: "Give exactly one of userId and login",
  });
const roleBody = z.object({ role: memberRole });

const CONFIRM = z
  .literal("true")
  .meta({ description: "Must be true; deleting a group cannot be undone" });

const USER_ONLY = "Needs a personal token; group and server keys cannot.";
const GROUP_KEY =
  "A group key reaches its own group only; server keys never reach groups.";

export const listGroups = defineEndpoint({
  id: "listGroups",
  method: "get",
  path: "/groups",
  scope: "groups:read",
  tag: "Groups",
  summary: "List groups",
  description: `Groups the caller is a member of or can administer. Use q and limit for autocomplete. ${GROUP_KEY}`,
  query: z.object({
    q: z.string().trim().max(100).optional().meta({
      description: "Case-insensitive match on the group name",
    }),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
  status: 200,
  response: dataOf(z.array(GroupSchema)),
});

export const getGroup = defineEndpoint({
  id: "getGroup",
  method: "get",
  path: "/groups/{groupId}",
  scope: "groups:read",
  tag: "Groups",
  summary: "Get a group",
  description: GROUP_KEY,
  params: groupParams,
  status: 200,
  response: dataOf(GroupSchema),
});

export const createGroup = defineEndpoint({
  id: "createGroup",
  method: "post",
  path: "/groups",
  scope: "groups:write",
  tag: "Groups",
  summary: "Create a group",
  description: `Needs the groups:create panel permission and admin rights on every listed server; the caller becomes the group's Admin. ${USER_ONLY}`,
  body: z.object({
    name: groupName,
    description: groupDescription.default(""),
    public: z.boolean().default(false),
    shareRecords: z.boolean().default(false),
    serverIds: z.array(resourceId).max(500).default([]),
  }),
  status: 201,
  response: dataOf(GroupSchema),
});

export const updateGroup = defineEndpoint({
  id: "updateGroup",
  method: "patch",
  path: "/groups/{groupId}",
  scope: "groups:write",
  tag: "Groups",
  summary: "Rename or change a group",
  description: `Fields left out keep their value. ${GROUP_KEY}`,
  params: groupParams,
  body: z.object({
    name: groupName.optional(),
    description: groupDescription.optional(),
    public: z.boolean().optional(),
    shareRecords: z.boolean().optional(),
  }),
  status: 200,
  response: dataOf(GroupSchema),
});

export const deleteGroup = defineEndpoint({
  id: "deleteGroup",
  method: "delete",
  path: "/groups/{groupId}",
  scope: "groups:write",
  tag: "Groups",
  summary: "Delete a group",
  description: `Soft delete; needs confirm=true. ${USER_ONLY}`,
  params: groupParams,
  query: z.object({ confirm: CONFIRM }),
  status: 204,
});

export const addGroupServer = defineEndpoint({
  id: "addGroupServer",
  method: "put",
  path: "/groups/{groupId}/servers/{serverId}",
  scope: "groups:write",
  tag: "Groups",
  summary: "Add a server to a group",
  description: `Needs admin rights on the server too; adding a server that is already in the group changes nothing. ${GROUP_KEY}`,
  params: groupServerParams,
  status: 204,
});

export const removeGroupServer = defineEndpoint({
  id: "removeGroupServer",
  method: "delete",
  path: "/groups/{groupId}/servers/{serverId}",
  scope: "groups:write",
  tag: "Groups",
  summary: "Remove a server from a group",
  description: `Needs admin rights on the server too. ${GROUP_KEY}`,
  params: groupServerParams,
  status: 204,
});

export const listGroupMembers = defineEndpoint({
  id: "listGroupMembers",
  method: "get",
  path: "/groups/{groupId}/members",
  scope: "members:read",
  tag: "Group members",
  summary: "List a group's members",
  description: `For group moderators and admins. ${GROUP_KEY}`,
  params: groupParams,
  status: 200,
  response: dataOf(z.array(MemberSchema)),
});

export const addGroupMember = defineEndpoint({
  id: "addGroupMember",
  method: "post",
  path: "/groups/{groupId}/members",
  scope: "members:write",
  tag: "Group members",
  summary: "Add a member to a group",
  description: `By panel user ID or Trackmania login; the user must already exist in the panel. ${GROUP_KEY}`,
  params: groupParams,
  body: addMemberBody,
  status: 201,
  response: dataOf(MemberSchema),
});

export const updateGroupMember = defineEndpoint({
  id: "updateGroupMember",
  method: "patch",
  path: "/groups/{groupId}/members/{userId}",
  scope: "members:write",
  tag: "Group members",
  summary: "Change a group member's role",
  description: `The last Admin cannot be demoted. ${GROUP_KEY}`,
  params: groupMemberParams,
  body: roleBody,
  status: 200,
  response: dataOf(MemberSchema),
});

export const removeGroupMember = defineEndpoint({
  id: "removeGroupMember",
  method: "delete",
  path: "/groups/{groupId}/members/{userId}",
  scope: "members:write",
  tag: "Group members",
  summary: "Remove a member from a group",
  description: `The last Admin cannot be removed. ${GROUP_KEY}`,
  params: groupMemberParams,
  status: 204,
});

export const listServerMembers = defineEndpoint({
  id: "listServerMembers",
  method: "get",
  path: "/servers/{serverId}/members",
  scope: "members:read",
  tag: "Server members",
  summary: "List a server's direct members",
  description: `Direct roles only, not access through groups. For server admins. ${USER_ONLY}`,
  params: serverParams,
  status: 200,
  response: dataOf(z.array(MemberSchema)),
});

export const addServerMember = defineEndpoint({
  id: "addServerMember",
  method: "post",
  path: "/servers/{serverId}/members",
  scope: "members:write",
  tag: "Server members",
  summary: "Add a direct member to a server",
  description: `By panel user ID or Trackmania login. ${USER_ONLY}`,
  params: serverParams,
  body: addMemberBody,
  status: 201,
  response: dataOf(MemberSchema),
});

export const updateServerMember = defineEndpoint({
  id: "updateServerMember",
  method: "patch",
  path: "/servers/{serverId}/members/{userId}",
  scope: "members:write",
  tag: "Server members",
  summary: "Change a server member's role",
  description: USER_ONLY,
  params: serverMemberParams,
  body: roleBody,
  status: 200,
  response: dataOf(MemberSchema),
});

export const removeServerMember = defineEndpoint({
  id: "removeServerMember",
  method: "delete",
  path: "/servers/{serverId}/members/{userId}",
  scope: "members:write",
  tag: "Server members",
  summary: "Remove a direct member from a server",
  description: USER_ONLY,
  params: serverMemberParams,
  status: 204,
});

export const groupEndpoints = [
  listGroups,
  getGroup,
  createGroup,
  updateGroup,
  deleteGroup,
  addGroupServer,
  removeGroupServer,
  listGroupMembers,
  addGroupMember,
  updateGroupMember,
  removeGroupMember,
  listServerMembers,
  addServerMember,
  updateServerMember,
  removeServerMember,
] as const;

export type ApiGroup = z.input<typeof GroupSchema>;
export type ApiMember = z.input<typeof MemberSchema>;
