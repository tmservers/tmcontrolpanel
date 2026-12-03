import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {
    users: { findUniqueOrThrow: vi.fn(), count: vi.fn() },
    userServers: { findMany: vi.fn() },
    groupMember: { findMany: vi.fn() },
    hetznerProjectUser: { findMany: vi.fn(), count: vi.fn() },
    apiKeys: { count: vi.fn() },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await action({ user: { id: "user-1" } }) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({ getClient: () => mocks.db }));

import { getAccountDeletionImpact } from "@/services/database/account";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.db.users.findUniqueOrThrow.mockResolvedValue({ admin: false });
  mocks.db.users.count.mockResolvedValue(0);
  mocks.db.userServers.findMany.mockResolvedValue([]);
  mocks.db.groupMember.findMany.mockResolvedValue([]);
  mocks.db.hetznerProjectUser.findMany.mockResolvedValue([]);
  mocks.db.hetznerProjectUser.count.mockResolvedValue(0);
  mocks.db.apiKeys.count.mockResolvedValue(0);
});

describe("getAccountDeletionImpact", () => {
  it("lists direct and group servers, direct role winning", async () => {
    mocks.db.userServers.findMany.mockResolvedValue([
      { server: { id: "s1", name: "Alpha" } },
    ]);
    mocks.db.groupMember.findMany.mockResolvedValue([
      {
        group: {
          name: "Clan",
          groupServers: [
            { server: { id: "s1", name: "Alpha" } },
            { server: { id: "s2", name: "Beta" } },
          ],
        },
      },
    ]);
    mocks.db.users.count.mockResolvedValue(2);
    mocks.db.apiKeys.count.mockResolvedValue(3);

    const { data } = await getAccountDeletionImpact();

    expect(data?.servers).toEqual([
      { id: "s1", name: "Alpha", groupName: null, otherAdmins: 2 },
      { id: "s2", name: "Beta", groupName: "Clan", otherAdmins: 2 },
    ]);
    expect(data?.apiKeys).toBe(3);
  });

  it("lists Hetzner projects with other admin counts", async () => {
    mocks.db.hetznerProjectUser.findMany.mockResolvedValue([
      { project: { id: "p1", name: "Prod" } },
    ]);
    mocks.db.hetznerProjectUser.count.mockResolvedValue(1);

    const { data } = await getAccountDeletionImpact();

    expect(data?.projects).toEqual([
      { id: "p1", name: "Prod", otherAdmins: 1 },
    ]);
  });

  it("flags lastAdmin only for an admin with no other active admin", async () => {
    mocks.db.users.findUniqueOrThrow.mockResolvedValue({ admin: true });
    expect((await getAccountDeletionImpact()).data?.lastAdmin).toBe(true);

    mocks.db.users.count.mockResolvedValue(1);
    expect((await getAccountDeletionImpact()).data?.lastAdmin).toBe(false);

    mocks.db.users.findUniqueOrThrow.mockResolvedValue({ admin: false });
    mocks.db.users.count.mockResolvedValue(0);
    expect((await getAccountDeletionImpact()).data?.lastAdmin).toBe(false);
  });
});
