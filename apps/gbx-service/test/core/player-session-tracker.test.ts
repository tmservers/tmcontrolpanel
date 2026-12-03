import { describe, expect, it, vi } from "vitest";
import {
  HEARTBEAT_MS,
  PlayerSessionTracker,
} from "../../src/core/players/player-session-tracker";
import { FakeClock, flush } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";
import { FakePlayerSessionRepository } from "../fakes/player-sessions";

const alice = { login: "alice", nickName: "Alice" };

function setup(repo = new FakePlayerSessionRepository()) {
  const clock = new FakeClock();
  const tracker = new PlayerSessionTracker({
    serverId: "s1",
    repo,
    clock,
    log: silentLogger,
  });
  return { clock, repo, tracker };
}

describe("PlayerSessionTracker", () => {
  it("records connect and disconnect times", async () => {
    const { clock, repo, tracker } = setup();
    tracker.connect(alice);
    await tracker.idle();
    await clock.advance(1_000);
    tracker.disconnect("alice");
    await tracker.idle();
    expect(repo.rows).toMatchObject([
      {
        login: "alice",
        connectedAt: new Date(1_000_000),
        lastSeenAt: new Date(1_001_000),
        endedAt: new Date(1_001_000),
      },
    ]);
  });

  it("closes a previous session on reconnect", async () => {
    const { clock, repo, tracker } = setup();
    tracker.connect(alice);
    await tracker.idle();
    await clock.advance(1_000);
    tracker.connect({ ...alice, nickName: "Alice again" });
    await tracker.idle();
    expect(repo.rows).toHaveLength(2);
    expect(repo.rows[0]?.endedAt).toEqual(new Date(1_001_000));
    expect(repo.rows[1]?.endedAt).toBeNull();
  });

  it("syncs stale and missing sessions", async () => {
    const { clock, repo, tracker } = setup();
    tracker.connect(alice);
    await tracker.idle();
    await clock.advance(500);
    tracker.sync([{ login: "bob", nickName: "Bob" }]);
    await tracker.idle();
    expect(repo.rows).toMatchObject([
      {
        login: "alice",
        lastSeenAt: new Date(1_000_000),
        endedAt: new Date(1_000_000),
      },
      { login: "bob", connectedAt: new Date(1_000_500), endedAt: null },
    ]);
  });

  it("touches sessions on heartbeat", async () => {
    const { clock, repo, tracker } = setup();
    tracker.sync([alice]);
    await tracker.idle();
    await clock.advance(HEARTBEAT_MS);
    await tracker.idle();
    expect(repo.rows[0]?.lastSeenAt).toEqual(
      new Date(1_000_000 + HEARTBEAT_MS),
    );
    await tracker.stop();
  });

  it("connection loss ends open sessions and stops heartbeat", async () => {
    const { clock, repo, tracker } = setup();
    tracker.sync([alice]);
    await tracker.idle();
    tracker.connectionLost();
    await tracker.idle();
    expect(repo.rows[0]?.endedAt).toEqual(new Date(1_000_000));
    expect(clock.pendingTimers()).toBe(0);
  });

  it("logs a repository error and continues later writes", async () => {
    const repo = new FakePlayerSessionRepository();
    const failing = vi
      .spyOn(repo, "open")
      .mockRejectedValueOnce(new Error("offline"));
    const error = vi.fn();
    const log = { ...silentLogger, error };
    const clock = new FakeClock();
    const tracker = new PlayerSessionTracker({
      serverId: "s1",
      repo,
      clock,
      log: log as typeof silentLogger,
    });
    tracker.connect(alice);
    tracker.connect({ login: "bob", nickName: "Bob" });
    await tracker.idle();
    expect(failing).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ op: "open" }),
      "Failed to record player session",
    );
    expect(repo.rows.map((row) => row.login)).toEqual(["bob"]);
  });

  it("flushes on stop and ignores later calls", async () => {
    const { clock, repo, tracker } = setup();
    tracker.connect(alice);
    await tracker.stop();
    tracker.connect({ login: "bob", nickName: "Bob" });
    tracker.sync([]);
    await flush();
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]?.endedAt).toEqual(new Date(1_000_000));
    expect(clock.pendingTimers()).toBe(0);
  });

  it("replaces a session left open by an outage instead of counting the downtime", async () => {
    const { clock, repo, tracker } = setup();
    tracker.connect(alice);
    await tracker.idle();
    await clock.advance(60 * 60_000);
    tracker.sync([alice]);
    await tracker.idle();
    expect(repo.rows).toMatchObject([
      { lastSeenAt: new Date(1_000_000), endedAt: new Date(1_000_000) },
      { connectedAt: new Date(1_000_000 + 60 * 60_000), endedAt: null },
    ]);
  });

  it("a late close from a previous owner keeps the new owner's sessions", async () => {
    const repo = new FakePlayerSessionRepository();
    await repo.sync("s1", [alice], new Date(2_000));
    await repo.closeAll("s1", new Date(1_000));
    await repo.close("s1", "alice", new Date(1_500));
    expect(repo.rows[0]?.endedAt).toBeNull();
  });
});
