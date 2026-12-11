import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  enableTask: vi.fn(),
  runTask: vi.fn(),
  deleteTask: vi.fn(),
  listSnapshots: vi.fn(),
  getSnapshot: vi.fn(),
  diff: vi.fn(),
  createSnapshot: vi.fn(),
  restore: vi.fn(),
  clone: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({
  takeRateLimitToken: async () => ({ allowed: true, retryAfterMs: 0 }),
}));
vi.mock("@/lib/api-keys/authenticate", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  authenticateApiKey: mocks.authenticate,
}));
vi.mock("@/services/database/scheduled-tasks", () => ({
  getScheduledTasksAs: mocks.listTasks,
  getScheduledTaskAs: mocks.getTask,
}));
vi.mock("@/actions/database/server-only/scheduled-tasks", () => ({
  createScheduledTaskAs: mocks.createTask,
  updateScheduledTaskAs: mocks.updateTask,
  setScheduledTaskEnabledAs: mocks.enableTask,
  runScheduledTaskNowAs: mocks.runTask,
  deleteScheduledTaskAs: mocks.deleteTask,
}));
vi.mock("@/services/database/snapshots", () => ({
  getServerSnapshotsAs: mocks.listSnapshots,
  getServerSnapshotAs: mocks.getSnapshot,
  getServerSnapshotDiffAs: mocks.diff,
}));
vi.mock("@/actions/database/server-only/snapshots", () => ({
  createSnapshotAs: mocks.createSnapshot,
  restoreSnapshotAs: mocks.restore,
  cloneSnapshotAs: mocks.clone,
}));

import * as taskEnabledRoute from "@/app/api/v1/servers/[serverId]/scheduled-tasks/[taskId]/enabled/route";
import * as taskRoute from "@/app/api/v1/servers/[serverId]/scheduled-tasks/[taskId]/route";
import * as taskRunRoute from "@/app/api/v1/servers/[serverId]/scheduled-tasks/[taskId]/run/route";
import * as tasksRoute from "@/app/api/v1/servers/[serverId]/scheduled-tasks/route";
import * as cloneRoute from "@/app/api/v1/servers/[serverId]/snapshots/[snapshotId]/clone/route";
import * as restoreRoute from "@/app/api/v1/servers/[serverId]/snapshots/[snapshotId]/restore/route";
import * as snapshotRoute from "@/app/api/v1/servers/[serverId]/snapshots/[snapshotId]/route";
import * as compareRoute from "@/app/api/v1/servers/[serverId]/snapshots/compare/route";
import * as snapshotsRoute from "@/app/api/v1/servers/[serverId]/snapshots/route";
import { ServerError } from "@/types/responses";
import { actor, ctx, onA, principal, req } from "./helpers/public-api";

const send = (method: string, path: string, body?: unknown) =>
  req(`/servers/server-a${path}`, { method, body });
const onTask = () => onA({ taskId: "task-1" });
const onSnapshot = () => onA({ snapshotId: "snap-1" });

const row = {
  id: "task-1",
  name: "Nightly restart",
  type: "restartMap",
  params: {},
  schedule: { kind: "cron", cron: "0 4 * * *", timezone: "UTC" },
  enabled: true,
  nextRunAt: new Date("2026-12-12T04:00:00Z"),
  lastRunAt: new Date("2026-12-11T04:00:00Z"),
  lastStatus: "success",
  lastError: null,
  lastDurationMs: 120,
  createdAt: new Date("2026-12-01T10:00:00Z"),
};
const apiTask = {
  id: "task-1",
  name: "Nightly restart",
  action: { type: "restartMap", params: {} },
  schedule: { kind: "cron", cron: "0 4 * * *", timezone: "UTC" },
  enabled: true,
  nextRunAt: "2026-12-12T04:00:00.000Z",
  lastRun: {
    at: "2026-12-11T04:00:00.000Z",
    status: "success",
    error: null,
    durationMs: 120,
  },
  createdAt: "2026-12-01T10:00:00.000Z",
};
const taskInput = {
  name: "Nightly restart",
  action: { type: "restartMap", params: {} },
  schedule: { kind: "cron", cron: "0 4 * * *", timezone: "UTC" },
  enabled: true,
};
const notFound = () => new ServerError("Not found", "NotFound");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authenticate.mockResolvedValue(principal());
});

describe("v1 scheduled tasks", () => {
  it("lists tasks with their next run and last result", async () => {
    mocks.listTasks.mockResolvedValue([
      row,
      { ...row, id: "task-2", lastRunAt: null, nextRunAt: null },
    ]);
    const res = await tasksRoute.GET(send("GET", "/scheduled-tasks"), onA());
    expect(mocks.listTasks).toHaveBeenCalledWith(actor, "server-a");
    expect(await res.json()).toEqual({
      data: [
        apiTask,
        { ...apiTask, id: "task-2", nextRunAt: null, lastRun: null },
      ],
    });
  });

  it("creates a task, enabled unless said otherwise", async () => {
    mocks.createTask.mockResolvedValue(row);
    const { enabled: _enabled, ...withoutEnabled } = taskInput;
    const res = await tasksRoute.POST(
      send("POST", "/scheduled-tasks", withoutEnabled),
      onA(),
    );
    expect(res.status).toBe(201);
    expect(mocks.createTask).toHaveBeenCalledWith(actor, "server-a", taskInput);
    expect(await res.json()).toEqual({ data: apiTask });
  });

  it("rejects an unknown action before reaching the action", async () => {
    const res = await tasksRoute.POST(
      send("POST", "/scheduled-tasks", {
        ...taskInput,
        action: { type: "rm -rf", params: {} },
      }),
      onA(),
    );
    expect(res.status).toBe(400);
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  it("answers 409 at the task limit", async () => {
    mocks.createTask.mockRejectedValue(
      new ServerError("At most 50", "LimitReached"),
    );
    const res = await tasksRoute.POST(
      send("POST", "/scheduled-tasks", taskInput),
      onA(),
    );
    expect(res.status).toBe(409);
  });

  it("updates, toggles, runs and deletes a task on the requested server", async () => {
    mocks.updateTask.mockResolvedValue(row);
    mocks.enableTask.mockResolvedValue({ ...row, enabled: false });

    let res = await taskRoute.PUT(
      send("PUT", "/scheduled-tasks/task-1", taskInput),
      onTask(),
    );
    expect(res.status).toBe(200);
    expect(mocks.updateTask).toHaveBeenCalledWith(
      actor,
      "server-a",
      "task-1",
      taskInput,
    );

    res = await taskEnabledRoute.PUT(
      send("PUT", "/scheduled-tasks/task-1/enabled", { enabled: false }),
      onTask(),
    );
    expect((await res.json()).data.enabled).toBe(false);
    expect(mocks.enableTask).toHaveBeenCalledWith(
      actor,
      "server-a",
      "task-1",
      false,
    );

    res = await taskRunRoute.POST(
      send("POST", "/scheduled-tasks/task-1/run"),
      onTask(),
    );
    expect(res.status).toBe(204);
    expect(mocks.runTask).toHaveBeenCalledWith(actor, "server-a", "task-1");

    res = await taskRoute.DELETE(
      send("DELETE", "/scheduled-tasks/task-1"),
      onTask(),
    );
    expect(res.status).toBe(204);
    expect(mocks.deleteTask).toHaveBeenCalledWith(actor, "server-a", "task-1");
  });

  it("refuses to run a disabled task with 409", async () => {
    mocks.runTask.mockRejectedValue(
      new ServerError("Enable the task first", "TaskDisabled"),
    );
    const res = await taskRunRoute.POST(
      send("POST", "/scheduled-tasks/task-1/run"),
      onTask(),
    );
    expect(res.status).toBe(409);
  });

  // The actions look tasks up by id and server, so another server's task is not found
  it("answers 404 for a task of another server", async () => {
    mocks.getTask.mockRejectedValue(notFound());
    mocks.deleteTask.mockRejectedValue(notFound());
    let res = await taskRoute.GET(
      send("GET", "/scheduled-tasks/task-b"),
      onA({ taskId: "task-b" }),
    );
    expect(res.status).toBe(404);
    expect(mocks.getTask).toHaveBeenCalledWith(actor, "server-a", "task-b");

    res = await taskRoute.DELETE(
      send("DELETE", "/scheduled-tasks/task-b"),
      onA({ taskId: "task-b" }),
    );
    expect(res.status).toBe(404);
  });

  it("needs tasks:read to read and tasks:write to change", async () => {
    mocks.authenticate.mockResolvedValue(principal(["tasks:read"]));
    let res = await tasksRoute.GET(send("GET", "/scheduled-tasks"), onA());
    expect(res.status).toBe(200);

    res = await taskRunRoute.POST(
      send("POST", "/scheduled-tasks/task-1/run"),
      onTask(),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MissingScope");
    expect(mocks.runTask).not.toHaveBeenCalled();

    mocks.authenticate.mockResolvedValue(principal(["tasks:write"]));
    res = await tasksRoute.GET(send("GET", "/scheduled-tasks"), onA());
    expect(res.status).toBe(403);
  });

  it("refuses servers outside the key", async () => {
    const res = await tasksRoute.GET(
      req("/servers/server-c/scheduled-tasks"),
      ctx({ serverId: "server-c" }),
    );
    expect(res.status).toBe(403);
    expect(mocks.listTasks).not.toHaveBeenCalled();
  });
});

describe("v1 snapshots", () => {
  const summary = {
    id: "snap-1",
    name: "Before cup",
    trigger: "manual",
    reason: null,
    createdAt: new Date("2026-12-10T18:00:00Z"),
    createdBy: "Creator",
  };
  const apiSummary = { ...summary, createdAt: "2026-12-10T18:00:00.000Z" };
  const restoreBody = { sections: ["server", "maps"], confirm: true };

  it("lists snapshots", async () => {
    mocks.listSnapshots.mockResolvedValue([summary]);
    const res = await snapshotsRoute.GET(send("GET", "/snapshots"), onA());
    expect(mocks.listSnapshots).toHaveBeenCalledWith(actor, "server-a");
    expect(await res.json()).toEqual({ data: [apiSummary] });
  });

  it("gets a snapshot with the service's redacted data", async () => {
    const data = {
      version: 1,
      server: { Name: "Cup" },
      game: { script: "Trackmania/TM_Cup_Online.Script.txt", settings: {} },
      maps: [{ file: "a.Map.Gbx", uid: "uid-a", name: "A" }],
      plugins: [
        {
          pluginId: "p1",
          slug: "ecm",
          enabled: true,
          version: "1.0.0",
          config: { apiKey: "[redacted]" },
        },
      ],
    };
    mocks.getSnapshot.mockResolvedValue({ ...summary, data });
    const res = await snapshotRoute.GET(
      send("GET", "/snapshots/snap-1"),
      onSnapshot(),
    );
    expect(mocks.getSnapshot).toHaveBeenCalledWith(actor, "server-a", "snap-1");
    expect(await res.json()).toEqual({ data: { ...apiSummary, data } });
  });

  it("answers 404 for a snapshot of another server", async () => {
    mocks.getSnapshot.mockRejectedValue(notFound());
    mocks.restore.mockRejectedValue(notFound());
    let res = await snapshotRoute.GET(
      send("GET", "/snapshots/snap-b"),
      onA({ snapshotId: "snap-b" }),
    );
    expect(res.status).toBe(404);

    res = await restoreRoute.POST(
      send("POST", "/snapshots/snap-b/restore", restoreBody),
      onA({ snapshotId: "snap-b" }),
    );
    expect(res.status).toBe(404);
    expect(mocks.restore).toHaveBeenCalledWith(actor, "server-a", "snap-b", [
      "server",
      "maps",
    ]);
  });

  it("takes a snapshot with the given name", async () => {
    mocks.createSnapshot.mockResolvedValue({ id: "snap-2" });
    const res = await snapshotsRoute.POST(
      send("POST", "/snapshots", { name: "  Before cup " }),
      onA(),
    );
    expect(res.status).toBe(201);
    expect(mocks.createSnapshot).toHaveBeenCalledWith(
      actor,
      "server-a",
      "Before cup",
    );
    expect(await res.json()).toEqual({
      data: { id: "snap-2", name: "Before cup" },
    });
  });

  it("compares with the live configuration by default", async () => {
    const result = {
      from: { id: "snap-1", name: "Before cup" },
      to: { id: "current", name: "Current configuration" },
      diff: {
        server: [{ key: "Name", before: "Cup", after: "Practice" }],
        game: [],
        maps: { added: [], removed: [], changed: [], reordered: false },
        plugins: [],
      },
    };
    mocks.diff.mockResolvedValue(result);
    const res = await compareRoute.GET(
      send("GET", "/snapshots/compare?from=snap-1"),
      onA(),
    );
    expect(mocks.diff).toHaveBeenCalledWith(
      actor,
      "server-a",
      "snap-1",
      "current",
    );
    expect(await res.json()).toEqual({ data: result });
  });

  it("requires confirm: true to restore", async () => {
    for (const body of [
      { sections: ["server"] },
      { sections: ["server"], confirm: false },
      { sections: ["server"], confirm: "yes" },
    ]) {
      const res = await restoreRoute.POST(
        send("POST", "/snapshots/snap-1/restore", body),
        onSnapshot(),
      );
      expect(res.status).toBe(400);
    }
    expect(mocks.restore).not.toHaveBeenCalled();
  });

  it("refuses an empty or unknown section list", async () => {
    for (const sections of [[], ["passwords"]]) {
      const res = await restoreRoute.POST(
        send("POST", "/snapshots/snap-1/restore", { sections, confirm: true }),
        onSnapshot(),
      );
      expect(res.status).toBe(400);
    }
    expect(mocks.restore).not.toHaveBeenCalled();
  });

  it("restores the chosen sections once each", async () => {
    mocks.restore.mockResolvedValue({ warnings: [] });
    const res = await restoreRoute.POST(
      send("POST", "/snapshots/snap-1/restore", {
        sections: ["maps", "maps", "game"],
        confirm: true,
      }),
      onSnapshot(),
    );
    expect(res.status).toBe(200);
    expect(mocks.restore).toHaveBeenCalledWith(actor, "server-a", "snap-1", [
      "maps",
      "game",
    ]);
    expect(await res.json()).toEqual({ data: { warnings: [] } });
  });

  it("answers 409 while another apply runs", async () => {
    mocks.restore.mockRejectedValue(
      new ServerError("Busy", "SnapshotApplyBusy"),
    );
    const res = await restoreRoute.POST(
      send("POST", "/snapshots/snap-1/restore", restoreBody),
      onSnapshot(),
    );
    expect(res.status).toBe(409);
  });

  describe("clone", () => {
    const cloneBody = {
      targetServerId: "server-b",
      sections: ["plugins"],
      confirm: true,
    };

    it("clones onto another server the key reaches", async () => {
      const result = {
        warnings: [],
        results: [{ section: "plugins", status: "done", messages: [] }],
      };
      mocks.clone.mockResolvedValue(result);
      const res = await cloneRoute.POST(
        send("POST", "/snapshots/snap-1/clone", cloneBody),
        onSnapshot(),
      );
      expect(res.status).toBe(200);
      expect(mocks.clone).toHaveBeenCalledWith(
        actor,
        "server-a",
        "snap-1",
        "server-b",
        ["plugins"],
      );
      expect(await res.json()).toEqual({ data: result });
    });

    it("refuses a target outside the key", async () => {
      const res = await cloneRoute.POST(
        send("POST", "/snapshots/snap-1/clone", {
          ...cloneBody,
          targetServerId: "server-c",
        }),
        onSnapshot(),
      );
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("Unauthorized");
      expect(mocks.clone).not.toHaveBeenCalled();
    });

    it("refuses a target the actor does not administer", async () => {
      mocks.clone.mockRejectedValue(
        new ServerError("Unauthorized", "Unauthorized"),
      );
      const res = await cloneRoute.POST(
        send("POST", "/snapshots/snap-1/clone", cloneBody),
        onSnapshot(),
      );
      expect(res.status).toBe(403);
    });

    it("requires confirm: true", async () => {
      const { confirm: _confirm, ...unconfirmed } = cloneBody;
      const res = await cloneRoute.POST(
        send("POST", "/snapshots/snap-1/clone", unconfirmed),
        onSnapshot(),
      );
      expect(res.status).toBe(400);
      expect(mocks.clone).not.toHaveBeenCalled();
    });
  });

  it("needs snapshots:read to read and snapshots:write to change", async () => {
    mocks.authenticate.mockResolvedValue(principal(["snapshots:read"]));
    mocks.listSnapshots.mockResolvedValue([]);
    let res = await snapshotsRoute.GET(send("GET", "/snapshots"), onA());
    expect(res.status).toBe(200);

    res = await restoreRoute.POST(
      send("POST", "/snapshots/snap-1/restore", restoreBody),
      onSnapshot(),
    );
    expect(res.status).toBe(403);
    expect(mocks.restore).not.toHaveBeenCalled();

    mocks.authenticate.mockResolvedValue(principal(["snapshots:write"]));
    res = await compareRoute.GET(
      send("GET", "/snapshots/compare?from=snap-1"),
      onA(),
    );
    expect(res.status).toBe(403);
    expect(mocks.diff).not.toHaveBeenCalled();
  });
});
