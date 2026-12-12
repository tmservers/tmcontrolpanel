import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, pageOf, paginationQuery, resourceId } from "./schemas";

// Panel user management for panel admins (#407); personal tokens with admin:users only

const userParams = z.object({ userId: resourceId });

export const PanelUserSchema = z
  .object({
    id: resourceId,
    login: z.string(),
    nickName: z.string(),
    admin: z.boolean(),
    permissions: z.array(z.string()).meta({
      description: "Panel-wide permissions, e.g. users:view or groups:create",
    }),
    authenticated: z.boolean().meta({
      description: "Whether the user has signed in to the panel",
    }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: "PanelUser" });

const NOTE =
  "Personal tokens only. Needs the same live panel permission as Admin → Users.";

export const listPanelUsers = defineEndpoint({
  id: "listPanelUsers",
  method: "get",
  path: "/admin/users",
  scope: "admin:users",
  tag: "Panel users",
  summary: "List panel users",
  description: `Users who have signed in to the panel, as on Admin → Users. Needs users:view. ${NOTE}`,
  query: paginationQuery.extend({
    q: z.string().trim().max(100).optional().meta({
      description: "Case-insensitive match on login or nickname",
    }),
  }),
  status: 200,
  response: pageOf(PanelUserSchema),
});

export const getPanelUser = defineEndpoint({
  id: "getPanelUser",
  method: "get",
  path: "/admin/users/{userId}",
  scope: "admin:users",
  tag: "Panel users",
  summary: "Get a panel user",
  description: `Needs users:view. ${NOTE}`,
  params: userParams,
  status: 200,
  response: dataOf(PanelUserSchema),
});

export const updatePanelUser = defineEndpoint({
  id: "updatePanelUser",
  method: "patch",
  path: "/admin/users/{userId}",
  scope: "admin:users",
  tag: "Panel users",
  summary: "Change a panel user's admin flag or permissions",
  description: `Needs users:edit. Only panel admins can edit admins or grant admin; others can only grant or remove permissions they hold. You cannot change your own admin flag, and the last panel admin cannot be demoted (409 LastAdmin). ${NOTE}`,
  params: userParams,
  body: z
    .object({
      admin: z.boolean().optional(),
      permissions: z.array(z.string().min(1).max(200)).max(500).optional(),
    })
    .refine((b) => b.admin !== undefined || b.permissions !== undefined, {
      message: "Give admin, permissions or both",
    }),
  status: 200,
  response: dataOf(PanelUserSchema),
});

export const deletePanelUser = defineEndpoint({
  id: "deletePanelUser",
  method: "delete",
  path: "/admin/users/{userId}",
  scope: "admin:users",
  tag: "Panel users",
  summary: "Delete a panel user",
  description: `Soft delete that also signs the user out and clears their admin flag and permissions; needs confirm=true and users:delete. You cannot delete yourself, and the last panel admin cannot be deleted (409 LastAdmin). ${NOTE}`,
  params: userParams,
  query: z.object({
    confirm: z
      .literal("true")
      .meta({ description: "Must be true; the user loses access at once" }),
  }),
  status: 204,
});

export const panelUserEndpoints = [
  listPanelUsers,
  getPanelUser,
  updatePanelUser,
  deletePanelUser,
] as const;

export type ApiPanelUser = z.input<typeof PanelUserSchema>;
