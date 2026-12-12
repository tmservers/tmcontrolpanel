import { describe, expect, it, vi } from "vitest";
import { TypedEventBus } from "../../../src/core/events";
import { LiveState } from "../../../src/core/live/live-state";
import type { ServerEventMap } from "../../../src/core/server/server-events";
import { ServerNotifier } from "../../../src/core/webhooks/server-notifier";
import { silentLogger } from "../../fakes/logger";

function setup() {
  const bus = new TypedEventBus<ServerEventMap>();
  const state = new LiveState();
  state.liveInfo.type = "timeattack";
  const emit = vi.fn();
  let disposing = false;
  const notifier = new ServerNotifier({
    serverId: "s1",
    serverName: () => "Server",
    bus,
    state,
    events: { emit },
    disposing: () => disposing,
    log: silentLogger,
    connections: {
      swap: vi.fn(async (_id, next) => (next === "up" ? null : "up")),
    },
  });
  return {
    bus,
    state,
    emit,
    notifier,
    disposing: (value: boolean) => {
      disposing = value;
    },
  };
}

describe("ServerNotifier", () => {
  it("emits scheduled_task.failed for failed runs only", () => {
    const ctx = setup();
    const run = {
      taskId: "t1",
      serverId: "s1",
      name: "Restart",
      type: "restart_map",
      scheduledFor: "2026-12-12T10:00:00.000Z",
      startedAt: "2026-12-12T10:00:00.000Z",
      durationMs: 40,
      details: null,
    } as const;
    ctx.notifier.taskRan({ ...run, status: "success", error: null } as never);
    ctx.notifier.taskRan({ ...run, status: "missed", error: "late" } as never);
    expect(ctx.emit).not.toHaveBeenCalled();
    ctx.notifier.taskRan({ ...run, status: "failed", error: "boom" } as never);
    expect(ctx.emit).toHaveBeenCalledWith(
      "s1",
      "Server",
      "scheduled_task.failed",
      {
        taskId: "t1",
        name: "Restart",
        type: "restart_map",
        error: "boom",
        scheduledFor: "2026-12-12T10:00:00.000Z",
        durationMs: 40,
      },
    );
  });

  it("emits connected only after a state change and suppresses disposal disconnects", async () => {
    const ctx = setup();
    ctx.bus.emit("connect");
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.emit).toHaveBeenCalledWith(
      "s1",
      "Server",
      "server.connected",
      {},
    );
    ctx.disposing(true);
    ctx.bus.emit("disconnect");
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.emit).toHaveBeenCalledTimes(1);
  });

  it("sorts EndMatch standings and maps successful kick and ban calls", () => {
    const ctx = setup();
    ctx.bus.emit("scores", {
      section: "EndMatch",
      players: [
        { rank: 2, login: "b", name: "Bee", matchpoints: 4, bestracetime: 0 },
        { rank: 1, login: "a", name: "A", matchpoints: 5, bestracetime: 1234 },
      ],
      useteams: false,
      winnerteam: -1,
      winnerplayer: "a",
      teams: [],
    } as never);
    expect(ctx.emit.mock.calls[0][2]).toBe("match.finished");
    expect(
      (ctx.emit.mock.calls[0][3] as any).standings.map((p: any) => p.login),
    ).toEqual(["a", "b"]);
    ctx.notifier.gbxCall("Kick", ["login", "reason"]);
    ctx.notifier.gbxCall("BanAndBlackList", ["bad", "rule"]);
    ctx.notifier.gbxCall("SetGameMode", ["x"]);
    expect(
      ctx.emit.mock.calls.slice(1).map((call) => [call[2], call[3]]),
    ).toEqual([
      ["player.kicked", { login: "login", reason: "reason" }],
      ["player.banned", { login: "bad", reason: "rule", blacklisted: true }],
    ]);
  });
  it("emits map.changed for a different map only, with the previous one", () => {
    const ctx = setup();
    const map = (UId: string, Name: string) => ({ UId, Name }) as never;
    ctx.notifier.mapLoaded(map("uid-1", "First"));
    ctx.notifier.mapLoaded(map("uid-1", "First"));
    ctx.notifier.mapLoaded(map("uid-2", ""));
    expect(ctx.emit.mock.calls.map((call) => [call[2], call[3]])).toEqual([
      [
        "map.changed",
        {
          mapUid: "uid-1",
          mapName: "First",
          previousMapUid: null,
          previousMapName: null,
        },
      ],
      [
        "map.changed",
        {
          mapUid: "uid-2",
          mapName: null,
          previousMapUid: "uid-1",
          previousMapName: "First",
        },
      ],
    ]);
  });
});
