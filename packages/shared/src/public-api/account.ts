import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, resourceId, ServerSchema } from "./schemas";

// Account and discovery endpoints for user tokens (#405); kept apart to ease parallel work

const ROLES = ["Admin", "Moderator", "Member"] as const;
const roleSchema = z.enum(ROLES);

const namedRole = (id: string) =>
  z.object({ id: resourceId, name: z.string(), role: roleSchema }).meta({ id });

export const MeSchema = z
  .object({
    id: resourceId,
    login: z.string().meta({ description: "Trackmania account login" }),
    displayName: z.string().meta({
      description: "Nickname, may contain Trackmania formatting tags",
    }),
    avatarUrl: z.string().nullable().meta({
      description: "Ubisoft avatar; null for accounts that never signed in",
    }),
    panelAdmin: z.boolean().meta({
      description:
        "Whether this token acts as a panel admin; false for a limited token",
    }),
    permissions: z.array(z.string()).meta({
      description: "Panel-wide permissions; a limited token has none",
    }),
    serverCount: z
      .int()
      .meta({ description: "Servers the token can reach right now" }),
    groups: z.array(namedRole("MeGroup")),
    cloudProjects: z.array(
      z
        .object({
          id: resourceId,
          name: z.string(),
          role: z.enum(["Admin", "Moderator"]),
        })
        .meta({ id: "MeCloudProject" }),
    ),
    token: z
      .object({
        id: resourceId,
        name: z.string(),
        scopes: z.array(z.string()),
        restricted: z.boolean(),
        restrictions: z
          .object({
            serverIds: z.array(resourceId).nullable(),
            groupIds: z.array(resourceId).nullable(),
            projectIds: z.array(resourceId).nullable(),
          })
          .meta({ description: "null means everything the user can reach" }),
      })
      .meta({ id: "MeToken" }),
  })
  .meta({ id: "Me" });

export const ListedServerSchema = ServerSchema.extend({
  role: roleSchema.optional().meta({
    description: "The user's highest role on this server; user tokens only",
  }),
  access: z
    .enum(["panel-admin", "direct", "group"])
    .optional()
    .meta({ description: "How the user reaches the server; user tokens only" }),
  online: z.boolean().optional().meta({
    description: "Whether the panel is connected; user tokens only",
  }),
}).meta({ id: "ListedServer" });

export const getMe = defineEndpoint({
  id: "getMe",
  method: "get",
  path: "/me",
  // Any user token may ask who it is; server and group keys are refused by the handler
  scope: null,
  tag: "Account",
  summary: "Describe the user this token acts as",
  description:
    "User tokens only. Roles and permissions are live, narrowed to the token's restrictions, and the token's own scopes and restrictions are included.",
  status: 200,
  response: dataOf(MeSchema),
});

export const listServers = defineEndpoint({
  id: "listServers",
  method: "get",
  path: "/servers",
  scope: null,
  tag: "Servers",
  summary: "List the servers this key can reach",
  description:
    "The key's server, or every server currently in the key's group. For a user token: the servers the user can reach within the token's restrictions, with their role and whether the panel is connected, filtered by `q` and capped by `limit` (default 100) for autocomplete.",
  query: z.object({
    q: z.string().trim().max(100).optional().meta({
      description:
        "Case-insensitive name search; names starting with it come first",
    }),
    limit: z.coerce.number().int().min(1).max(100).optional().meta({
      description: "At most this many servers; user tokens default to 100",
    }),
  }),
  status: 200,
  response: dataOf(z.array(ListedServerSchema)),
});

export const accountEndpoints = [getMe] as const;

export type ApiMe = z.output<typeof MeSchema>;
export type ApiListedServer = z.output<typeof ListedServerSchema>;
