import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  auditCreate: vi.fn(),
  publish: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/api-keys/context", () => ({ currentApiKeyId: () => "key-1" }));
vi.mock("@/lib/gbx-service", () => ({ publishServerEvent: mocks.publish }));
vi.mock("@/lib/dbclient", () => {
  const tx = {
    scheduledTasks: { update: mocks.update },
    auditLogs: { create: mocks.auditCreate },
  };
  return {
    getClient: () => ({
      scheduledTasks: { findFirst: mocks.findFirst },
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    }),
  };
});

import {
  deleteScheduledTaskAs,
  runScheduledTaskNowAs,
} from "@/actions/database/server-only/scheduled-tasks";
import type { Actor } from "@/lib/actor";
import { sessionClaimsSchema } from "@tmcontrolpanel/shared";

// Shaped like an API key's actor: admin of server-a only
const actor: Actor = {
  userId: "user-1",
  login: "creator",
  displayName: "Bot (API key)",
  apiKeyId: "key-1",
  claims: sessionClaimsSchema.parse({
    id: "user-1",
    login: "creator",
    displayName: "Bot (API key)",
    admin: false,
    servers: [{ id: "server-a", name: "A", role: "Admin" }],
  }),
};

const task = {
  id: "task-1",
  name: "Nightly restart",
  type: "restartMap",
  params: {},
  cron: "0 4 * * *",
  intervalMinutes: null,
  timezone: "UTC",
  enabled: true,
  nextRunAt: null,
  lastRunAt: null,
  lastStatus: null,
  lastError: null,
  lastDurationMs: null,
  createdAt: new Date(0),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findFirst.mockResolvedValue(task);
});

describe("scheduled task actions as an actor", () => {
  it("only find tasks of the requested server that are not deleted", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(
      deleteScheduledTaskAs(actor, "server-a", "task-b"),
    ).rejects.toMatchObject({ name: "NotFound" });
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "task-b", serverId: "server-a", deletedAt: null },
      }),
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuse servers the actor does not administer", async () => {
    await expect(
      runScheduledTaskNowAs(actor, "server-b", "task-1"),
    ).rejects.toMatchObject({ name: "Unauthorized" });
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("soft delete with the panel's audit entry, recording the key", async () => {
    await deleteScheduledTaskAs(actor, "server-a", "task-1");
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "task-1" },
      data: { deletedAt: expect.any(Date), enabled: false, nextRunAt: null },
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        targetId: "server-a",
        action: "server.scheduled-tasks.delete",
        details: { id: "task-1", name: "Nightly restart", type: "restartMap" },
        apiKeyId: "key-1",
      }),
    });
    expect(mocks.publish).toHaveBeenCalledWith({
      type: "server.tasks.updated",
      serverId: "server-a",
    });
  });
});
