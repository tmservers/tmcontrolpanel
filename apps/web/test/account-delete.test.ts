import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const methods = Object.fromEntries(
    [
      "notifications.deleteMany",
      "groupMember.deleteMany",
      "cloudProjectUser.deleteMany",
      "userServers.deleteMany",
      "apiKeys.deleteMany",
      "codriverRequests.deleteMany",
      "chatMessages.deleteMany",
      "chatMessages.updateMany",
      "playerSessions.deleteMany",
      "auditLogs.updateMany",
      "auditLogs.create",
      "webhooks.updateMany",
      "serverSnapshots.updateMany",
      "matchSetups.updateMany",
      "matchEvents.updateMany",
      "codriverAccessRules.updateMany",
      "groupBans.updateMany",
      "plugins.updateMany",
      "pluginVersions.updateMany",
      "serverPlugins.updateMany",
      "users.update",
      "users.findUnique",
      "users.count",
    ].map((key) => [key, vi.fn().mockResolvedValue({})]),
  ) as Record<string, ReturnType<typeof vi.fn>>;
  const tx: any = {};
  for (const [key, value] of Object.entries(methods)) {
    const [model, method] = key.split(".");
    tx[model] ??= {};
    tx[model][method] = value;
  }
  return {
    methods,
    tx,
    session: { user: { id: "user-1" } },
    transaction: vi.fn(async (fn: (arg: unknown) => Promise<unknown>) =>
      fn(tx),
    ),
    disconnectTmevents: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await action(mocks.session) };
    } catch (error) {
      return { error: (error as Error).message, code: (error as Error).name };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ $transaction: mocks.transaction }),
}));
vi.mock("@/lib/tmevents/oauth", () => ({
  disconnectTmevents: mocks.disconnectTmevents,
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  auditLogData: vi.fn(() => ({})),
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));

import { deleteOwnAccount } from "@/actions/database/account";

beforeEach(() => {
  vi.clearAllMocks();
  for (const method of Object.values(mocks.methods))
    method.mockResolvedValue({});
  mocks.transaction.mockImplementation(async (fn) => fn(mocks.tx));
  mocks.tx.users.findUnique.mockResolvedValue({
    login: "driver",
    admin: false,
  });
  mocks.tx.users.count.mockResolvedValue(1);
});

describe("deleteOwnAccount", () => {
  it("rejects a wrong confirmation without writing", async () => {
    const result = await deleteOwnAccount("nope");
    expect(result.code).toBe("InvalidInput");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects the last admin and deletes nothing", async () => {
    mocks.tx.users.findUnique.mockResolvedValue({
      login: "driver",
      admin: true,
    });
    mocks.tx.users.count.mockResolvedValue(0);
    const result = await deleteOwnAccount("DELETE");
    expect(result.code).toBe("LastAdmin");
    expect(mocks.tx.notifications.deleteMany).not.toHaveBeenCalled();
    expect(mocks.tx.users.update).not.toHaveBeenCalled();
  });

  it("deletes personal data transactionally and resets the account", async () => {
    const result = await deleteOwnAccount("DELETE");
    expect(result.error).toBeUndefined();
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.tx.notifications.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(mocks.tx.groupMember.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(mocks.tx.cloudProjectUser.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(mocks.tx.userServers.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(mocks.tx.apiKeys.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ createdById: "user-1" }, { userId: "user-1" }] },
    });
    expect(mocks.tx.codriverRequests.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ userId: "user-1" }, { login: "driver" }] },
    });
    expect(mocks.tx.chatMessages.deleteMany).toHaveBeenCalledWith({
      where: { login: "driver" },
    });
    expect(mocks.tx.playerSessions.deleteMany).toHaveBeenCalledWith({
      where: { login: "driver" },
    });
    expect(mocks.tx.users.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: expect.objectContaining({
        authenticated: false,
        admin: false,
        permissions: [],
        ubiUid: null,
      }),
    });
    expect(mocks.tx.auditLogs.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      data: { userId: null },
    });
    for (const model of ["matchSetups", "matchEvents"]) {
      expect(mocks.tx[model].updateMany).toHaveBeenCalledWith({
        where: { createdById: "user-1" },
        data: { createdById: null },
      });
    }
    expect(mocks.disconnectTmevents).toHaveBeenCalledWith("user-1");
  });
});
