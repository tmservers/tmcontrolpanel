import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => ({
  config: {
    DISCORD_BOT: {
      URL: "https://bot.example.com",
      APPLICATION_ID: "123456789012345678",
    },
  },
  grants: [] as Row[],
  hooks: [] as Row[],
  hookFind: vi.fn(),
  claims: {} as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/config", () => ({ default: mocks.config }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/server-credentials", () => ({
  decryptServerPassword: (v: string) => v,
}));
vi.mock("@/lib/actor", () => ({
  actorForLogin: async (login: string) => ({ claims: mocks.claims[login] }),
}));

let currentSession: any;

// Same role check as withAuth, so unauthorized callers never reach the service
vi.mock("@/lib/actions", async () => {
  const { hasPermissionSync } = await import("@/lib/utils");
  return {
    doServerActionWithAuth: async (
      roles: string[],
      action: (session: unknown) => Promise<unknown>,
    ) => {
      try {
        if (!hasPermissionSync(currentSession, roles)) {
          throw new Error("Unauthorized");
        }
        return { data: await action(currentSession) };
      } catch (error) {
        return { data: undefined, error: (error as Error).message };
      }
    },
  };
});

vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({
    groupServers: {
      findMany: async () => [{ groupId: "group-1" }],
    },
    oAuthGrants: {
      findMany: async ({ where }: { where: Row }) =>
        mocks.grants.filter(
          (g) => g.clientId === where.clientId && g.revokedAt === null,
        ),
    },
    apiKeys: {
      findMany: async () => [
        { grantId: "g-server", lastUsedAt: new Date("2026-12-10T00:00:00Z") },
      ],
    },
    webhooks: {
      findMany: async (args: { where: Row }) => {
        mocks.hookFind(args);
        return mocks.hooks.filter(
          (h) =>
            h.clientId === args.where.clientId &&
            (args.where.serverId
              ? h.serverId === args.where.serverId
              : h.groupId === args.where.groupId),
        );
      },
    },
  }),
}));

import { discordInviteUrl } from "@/lib/discord/invite";
import {
  getGroupDiscord,
  getServerDiscord,
  grantReaches,
} from "@/services/database/discord-integration";

const claims = (extra: Row = {}) => ({
  id: "x",
  login: "x",
  displayName: "X",
  admin: false,
  permissions: [],
  servers: [],
  groups: [],
  adminGroups: [],
  projects: [],
  ...extra,
});

const session = (extra: Row = {}) => ({
  user: { ...claims(extra), id: "viewer" },
});

const grant = (id: string, extra: Row = {}) => ({
  id,
  clientId: "discord-bot",
  userId: `u-${id}`,
  user: { id: `u-${id}`, login: `login-${id}`, nickName: `Nick ${id}` },
  scopes: ["server:read"],
  label: `Guild ${id}`,
  restrictServerIds: null,
  restrictGroupIds: null,
  restrictProjectIds: null,
  createdAt: new Date("2026-12-01T00:00:00Z"),
  lastUsedAt: null,
  revokedAt: null,
  ...extra,
});

const serverAdmin = () =>
  session({ servers: [{ id: "server-a", name: "A", role: "Admin" }] });

beforeEach(() => {
  mocks.config.DISCORD_BOT.URL = "https://bot.example.com";
  mocks.hookFind.mockClear();
  mocks.grants = [];
  mocks.hooks = [];
  mocks.claims = {};
  currentSession = serverAdmin();
});

const reach = (id: string) =>
  claims({ servers: [{ id, name: id, role: "Member" }] });

describe("grantReaches", () => {
  it("honours restriction lists and the user's live roles", () => {
    const target = { type: "server", serverId: "server-a" } as const;
    const none = { serverIds: null, groupIds: null, projectIds: null };
    expect(grantReaches(reach("server-a") as never, none, target, [])).toBe(
      true,
    );
    expect(grantReaches(reach("server-b") as never, none, target, [])).toBe(
      false,
    );
    expect(
      grantReaches(
        reach("server-a") as never,
        { serverIds: ["server-b"], groupIds: [], projectIds: [] },
        target,
        [],
      ),
    ).toBe(false);
    // A panel admin's restricted token reaches exactly what it lists
    const admin = claims({ admin: true });
    expect(
      grantReaches(
        admin as never,
        { serverIds: [], groupIds: ["group-1"], projectIds: [] },
        target,
        ["group-1"],
      ),
    ).toBe(true);
    expect(
      grantReaches(
        admin as never,
        { serverIds: ["server-b"], groupIds: [], projectIds: [] },
        target,
        ["group-1"],
      ),
    ).toBe(false);
  });
});

describe("getServerDiscord", () => {
  it("lists only Discord grants that can act on the server", async () => {
    mocks.claims = {
      "login-g-server": reach("server-a"),
      "login-g-unrestricted": reach("server-a"),
      "login-g-stranger": reach("server-b"),
      "login-g-other": reach("server-b"),
      "login-g-revoked": reach("server-a"),
      "login-g-foreign": reach("server-a"),
    };
    mocks.grants = [
      grant("g-server", {
        restrictServerIds: ["server-a"],
        restrictGroupIds: [],
        restrictProjectIds: [],
      }),
      grant("g-unrestricted"),
      grant("g-stranger"),
      grant("g-other", {
        restrictServerIds: ["server-a"],
        restrictGroupIds: [],
        restrictProjectIds: [],
      }),
      grant("g-revoked", { revokedAt: new Date() }),
      grant("g-foreign", { clientId: "other-app" }),
    ];

    const { data, error } = await getServerDiscord("server-a");
    expect(error).toBeUndefined();
    expect(data!.grants.map((g) => g.id).sort()).toEqual([
      "g-server",
      "g-unrestricted",
    ]);
    const row = data!.grants.find((g) => g.id === "g-server")!;
    expect(row.guildName).toBe("Guild g-server");
    expect(row.user.nickName).toBe("Nick g-server");
    expect(row.limited).toBe(true);
    // Token use is newer than the grant's own timestamp
    expect(row.lastUsedAt).toEqual(new Date("2026-12-10T00:00:00Z"));
    expect(data!.inviteUrl).toContain("client_id=123456789012345678");
    expect(data!.inviteUrl).toContain("scope=bot+applications.commands");
  });

  it("only offers revoke to the linked user or holders of api-keys:revoke", async () => {
    mocks.claims = { "login-g1": reach("server-a") };
    mocks.grants = [grant("g1", { userId: "viewer" })];
    mocks.grants.push(grant("g2", { userId: "someone" }));
    mocks.claims["login-g2"] = reach("server-a");

    const mine = await getServerDiscord("server-a");
    expect(
      Object.fromEntries(mine.data!.grants.map((g) => [g.id, g.canRevoke])),
    ).toEqual({ g1: true, g2: false });

    currentSession = session({
      servers: [{ id: "server-a", name: "A", role: "Admin" }],
      permissions: ["api-keys:revoke"],
    });
    const all = await getServerDiscord("server-a");
    expect(all.data!.grants.every((g) => g.canRevoke)).toBe(true);
  });

  it("returns only the bot's webhooks of this server", async () => {
    mocks.hooks = [
      {
        id: "h1",
        name: "Bot feed",
        type: "generic",
        url: "https://bot.example.com/hook/secret-token",
        secret: "s",
        events: [],
        enabled: true,
        serverId: "server-a",
        groupId: null,
        clientId: "discord-bot",
        createdAt: new Date(),
        server: { id: "server-a", name: "A" },
        group: null,
        createdBy: null,
        deliveries: [],
      },
      {
        id: "h2",
        name: "Other server",
        type: "generic",
        url: "https://bot.example.com/x",
        secret: null,
        events: [],
        enabled: true,
        serverId: "server-b",
        groupId: null,
        clientId: "discord-bot",
        createdAt: new Date(),
        server: { id: "server-b", name: "B" },
        group: null,
        createdBy: null,
        deliveries: [],
      },
      {
        id: "h3",
        name: "Panel hook",
        type: "generic",
        url: "https://example.com/x",
        secret: null,
        events: [],
        enabled: true,
        serverId: "server-a",
        groupId: null,
        clientId: null,
        createdAt: new Date(),
        server: { id: "server-a", name: "A" },
        group: null,
        createdBy: null,
        deliveries: [],
      },
    ];
    const { data } = await getServerDiscord("server-a");
    expect(data!.webhooks.map((h) => h.id)).toEqual(["h1"]);
    // The full URL (it holds a token) never reaches the browser
    expect(JSON.stringify(data)).not.toContain("secret-token");
    expect(mocks.hookFind.mock.calls[0][0].where).toMatchObject({
      deletedAt: null,
      serverId: "server-a",
    });
  });

  it("rejects users who are not admins of the server", async () => {
    mocks.grants = [grant("g1")];
    for (const s of [
      session({ servers: [{ id: "server-a", name: "A", role: "Moderator" }] }),
      session({ servers: [{ id: "server-b", name: "B", role: "Admin" }] }),
    ]) {
      currentSession = s;
      const res = await getServerDiscord("server-a");
      expect(res.error).toBe("Unauthorized");
      expect(res.data).toBeUndefined();
    }
  });

  it("allows admins through a group, and rejects malformed ids", async () => {
    currentSession = session({
      groups: [
        {
          id: "group-1",
          name: "G",
          role: "Admin",
          servers: [{ id: "server-a", name: "A" }],
        },
      ],
    });
    expect((await getServerDiscord("server-a")).error).toBeUndefined();
    await expect(getServerDiscord("../x")).rejects.toThrow("Invalid");
  });

  it("is off when DISCORD_BOT_URL is empty", async () => {
    mocks.config.DISCORD_BOT.URL = "";
    const res = await getServerDiscord("server-a");
    expect(res.error).toMatch(/turned off/);
    expect(res.data).toBeUndefined();
  });
});

describe("getGroupDiscord", () => {
  it("is limited to admins of the group and lists grants that reach it", async () => {
    mocks.claims = {
      "login-g1": claims({
        groups: [{ id: "group-1", name: "G", role: "Member", servers: [] }],
      }),
      "login-g2": claims(),
    };
    mocks.grants = [grant("g1"), grant("g2")];

    currentSession = session();
    expect((await getGroupDiscord("group-1")).error).toBe("Unauthorized");

    currentSession = session({
      groups: [{ id: "group-1", name: "G", role: "Moderator", servers: [] }],
    });
    expect((await getGroupDiscord("group-1")).error).toBe("Unauthorized");

    currentSession = session({
      groups: [{ id: "group-1", name: "G", role: "Admin", servers: [] }],
    });
    const { data } = await getGroupDiscord("group-1");
    expect(data!.grants.map((g) => g.id)).toEqual(["g1"]);
  });
});

describe("discordInviteUrl", () => {
  it("builds the invite with the bot and command scopes", () => {
    const url = new URL(discordInviteUrl("123456789012345678")!);
    expect(url.origin + url.pathname).toBe(
      "https://discord.com/oauth2/authorize",
    );
    expect(url.searchParams.get("scope")).toBe("bot applications.commands");
  });

  it("returns null without a valid application id", () => {
    expect(discordInviteUrl("")).toBeNull();
    expect(discordInviteUrl("abc&scope=admin")).toBeNull();
  });
});
