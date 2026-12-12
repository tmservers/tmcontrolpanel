import {
  DEFAULT_WATCHDOG_SETTINGS,
  watchdogBackoffMs,
} from "@tmcontrolpanel/shared";
import { describe, expect, it, vi } from "vitest";
import {
  Watchdog,
  watchdogHistory,
  type WatchdogProbe,
} from "../../src/core/server/watchdog";
import { FakeClock, flush } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";

function setup(overrides: Record<string, unknown> = {}) {
  const clock = new FakeClock();
  const state = {
    connected: true,
    manuallyOffline: false,
    players: 0,
    pingFails: false,
    // The mode script answers Pause.GetStatus probes
    scriptAlive: true,
  };
  let watchdog: Watchdog;
  const probe: WatchdogProbe = {
    connected: () => state.connected,
    manuallyOffline: () => state.manuallyOffline,
    ping: vi.fn(async () => {
      if (state.pingFails) throw new Error("ping failed");
    }),
    playerCount: () => state.players,
    reconnect: vi.fn(async () => undefined),
    callScript: vi.fn(async (_method: string, ...params: unknown[]) => {
      if (!state.scriptAlive) return;
      const body = JSON.stringify({ responseid: params[0], active: false });
      queueMicrotask(() =>
        watchdog.callback("ManiaPlanet.ModeScriptCallbackArray", [
          "Maniaplanet.Pause.Status",
          [body],
        ]),
      );
    }),
  };
  const recovery = { recover: vi.fn(async () => ({ ok: true })) };
  const emit = vi.fn();
  watchdog = new Watchdog({
    serverId: "s1",
    clock,
    log: silentLogger,
    probe,
    recovery,
    emit,
    ...overrides,
  });
  const configure = (settings: Record<string, unknown> = {}) =>
    watchdog.configure({
      ...DEFAULT_WATCHDOG_SETTINGS,
      enabled: true,
      ...settings,
    } as typeof DEFAULT_WATCHDOG_SETTINGS);
  return { clock, state, probe, recovery, emit, watchdog, configure };
}

// Runs a check that waits for a probe answer that never comes
async function tickWaiting(h: ReturnType<typeof setup>): Promise<void> {
  const tick = h.watchdog.tick();
  // Lets the check reach the probe and start its timeout
  await flush();
  await h.clock.advance(DEFAULT_WATCHDOG_SETTINGS.pingTimeoutSec * 1000);
  await tick;
}

describe("Watchdog", () => {
  it("does nothing while disabled or manually offline", async () => {
    const h = setup();
    h.state.pingFails = true;
    await h.watchdog.tick();
    h.configure();
    h.state.manuallyOffline = true;
    await h.watchdog.tick();
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.recovery.recover).not.toHaveBeenCalled();
  });

  it("opens a ping incident at the threshold and starts recovery", async () => {
    const h = setup();
    h.configure({ action: "restart", pingFailures: 2, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    expect(h.emit).not.toHaveBeenCalled();
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenNthCalledWith(1, "watchdog.unhealthy", {
      reason: "ping",
      detail: "2 pings in a row failed",
    });
    expect(h.recovery.recover).toHaveBeenCalledWith({
      serverId: "s1",
      action: "restart",
      reason: "ping",
      attempt: 1,
    });
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.recovering",
      expect.objectContaining({
        action: "restart",
        reason: "ping",
        attempt: 1,
        ok: true,
      }),
    );
  });

  it("uses doubled backoff and emits gave_up once after max attempts", async () => {
    const h = setup();
    h.configure({
      action: "restart",
      pingFailures: 1,
      offlineSec: 0,
      backoffSec: 30,
      maxAttempts: 3,
    });
    h.state.pingFails = true;
    await h.watchdog.tick();
    for (const attempt of [1, 2]) {
      const delay = watchdogBackoffMs(30, attempt);
      await h.clock.advance(delay - 1);
      await h.watchdog.tick();
      expect(h.recovery.recover).toHaveBeenCalledTimes(attempt);
      await h.clock.advance(1);
      await h.watchdog.tick();
      expect(h.recovery.recover).toHaveBeenCalledTimes(attempt + 1);
    }
    await h.clock.advance(watchdogBackoffMs(30, 3));
    await h.watchdog.tick();
    expect(h.recovery.recover).toHaveBeenCalledTimes(3);
    expect(h.emit).toHaveBeenCalledTimes(5);
    expect(h.emit).toHaveBeenLastCalledWith("watchdog.gave_up", {
      reason: "ping",
      attempts: 3,
    });
    await h.clock.advance(120_000);
    await h.watchdog.tick();
    expect(h.recovery.recover).toHaveBeenCalledTimes(3);
    expect(
      h.emit.mock.calls.filter(([type]) => type === "watchdog.gave_up"),
    ).toHaveLength(1);
  });

  it("notifies once without attempting recovery", async () => {
    const h = setup();
    h.configure({ action: "notify", pingFailures: 1, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    await h.watchdog.tick();
    expect(
      h.emit.mock.calls.filter(([type]) => type === "watchdog.unhealthy"),
    ).toHaveLength(1);
    expect(h.recovery.recover).not.toHaveBeenCalled();
  });

  it("detects offline duration and rate limits reconnect while an incident is open", async () => {
    const h = setup();
    h.configure({ action: "restart", offlineSec: 60, backoffSec: 30 });
    h.state.connected = false;
    await h.watchdog.tick();
    await h.clock.advance(60_000);
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.objectContaining({ reason: "offline" }),
    );
    await h.clock.advance(30_000);
    await h.watchdog.tick();
    expect(h.probe.reconnect).toHaveBeenCalledTimes(1);
    await h.clock.advance(29_999);
    await h.watchdog.tick();
    expect(h.probe.reconnect).toHaveBeenCalledTimes(1);
  });

  it("emits recovered with duration and clears the incident after health returns", async () => {
    const h = setup();
    h.configure({ action: "restart", pingFailures: 1, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    await h.clock.advance(5_000);
    h.state.pingFails = false;
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenCalledWith("watchdog.recovered", {
      attempts: 1,
      downtimeMs: 5_000,
    });
    expect(h.watchdog.state.incident).toBeNull();
  });

  it("detects callback silence and player stalls, with activity resetting stall time", async () => {
    const h = setup();
    h.configure({
      action: "notify",
      callbackSilenceSec: 60,
      playerStallSec: 60,
    });
    await h.clock.advance(60_000);
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.objectContaining({ reason: "callbackSilence" }),
    );

    const stall = setup();
    stall.configure({
      action: "notify",
      callbackSilenceSec: 0,
      playerStallSec: 60,
      pingFailures: 1,
    });
    stall.state.players = 1;
    stall.state.scriptAlive = false;
    await stall.clock.advance(59_000);
    stall.watchdog.callback("ManiaPlanet.ModeScriptCallbackArray", [
      "Trackmania.Event.WayPoint",
      ["{}"],
    ]);
    await stall.clock.advance(59_000);
    await stall.watchdog.tick();
    expect(stall.emit).not.toHaveBeenCalled();
    await stall.clock.advance(1_000);
    await tickWaiting(stall);
    expect(stall.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.objectContaining({ reason: "playerStall" }),
    );

    const empty = setup();
    empty.configure({
      action: "notify",
      callbackSilenceSec: 0,
      playerStallSec: 60,
    });
    await empty.clock.advance(120_000);
    await empty.watchdog.tick();
    expect(empty.emit).not.toHaveBeenCalled();
  });

  it("does not report AFK players while the mode script still answers", async () => {
    const h = setup();
    h.configure({
      action: "restart",
      callbackSilenceSec: 0,
      playerStallSec: 60,
      pingFailures: 2,
    });
    h.state.players = 3;
    await h.clock.advance(30 * 60_000);
    await h.watchdog.tick();
    await h.clock.advance(60_000);
    await h.watchdog.tick();
    expect(h.probe.callScript).toHaveBeenCalledWith(
      "Maniaplanet.Pause.GetStatus",
      expect.stringMatching(/^tmcp-watchdog-/),
    );
    expect(h.emit).not.toHaveBeenCalled();

    // A frozen mode script is a stall after pingFailures unanswered probes
    h.state.scriptAlive = false;
    await h.clock.advance(60_000);
    await tickWaiting(h);
    expect(h.emit).not.toHaveBeenCalled();
    await tickWaiting(h);
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.objectContaining({ reason: "playerStall" }),
    );
    expect(h.recovery.recover).toHaveBeenCalledTimes(1);
  });

  it("reports recovery errors and missing recovery clients", async () => {
    const thrown = setup();
    thrown.configure({ action: "restart", pingFailures: 1, offlineSec: 0 });
    thrown.state.pingFails = true;
    thrown.recovery.recover.mockRejectedValueOnce(
      new Error("panel unavailable"),
    );
    await thrown.watchdog.tick();
    expect(thrown.emit).toHaveBeenCalledWith(
      "watchdog.recovering",
      expect.objectContaining({ ok: false, error: "panel unavailable" }),
    );

    const missing = setup();
    missing.state.pingFails = true;
    const noClient = new Watchdog({
      serverId: "s1",
      clock: missing.clock,
      log: silentLogger,
      probe: missing.probe,
      emit: missing.emit,
    });
    noClient.configure({
      ...DEFAULT_WATCHDOG_SETTINGS,
      enabled: true,
      action: "restart",
      pingFailures: 1,
      offlineSec: 0,
      hetznerProjectId: "p",
      cloudServerId: "1",
      tmServerNumber: 1,
    });
    await noClient.tick();
    expect(missing.emit).toHaveBeenCalledWith(
      "watchdog.recovering",
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining("PANEL_INTERNAL_URL"),
      }),
    );
  });

  it("clears an incident when disabled without emitting events", async () => {
    const h = setup();
    h.configure({ action: "restart", pingFailures: 1, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    h.emit.mockClear();
    h.watchdog.configure(null);
    expect(h.watchdog.state.incident).toBeNull();
    expect(h.emit).not.toHaveBeenCalled();
  });

  it("stops recovering and alerting after an acknowledgement, until the next incident", async () => {
    const h = setup();
    h.configure({
      action: "restart",
      pingFailures: 1,
      offlineSec: 0,
      backoffSec: 30,
      maxAttempts: 2,
    });
    expect(h.watchdog.acknowledge()).toBe("none");
    h.state.pingFails = true;
    await h.watchdog.tick();
    expect(h.recovery.recover).toHaveBeenCalledTimes(1);

    expect(h.watchdog.acknowledge()).toBe("acknowledged");
    expect(h.watchdog.acknowledge()).toBe("already");
    expect(h.emit).toHaveBeenLastCalledWith("watchdog.acknowledged", {
      reason: "ping",
      attempts: 1,
    });
    h.emit.mockClear();

    for (let i = 0; i < 3; i++) {
      await h.clock.advance(watchdogBackoffMs(30, 3));
      await h.watchdog.tick();
    }
    expect(h.recovery.recover).toHaveBeenCalledTimes(1);
    expect(h.emit).not.toHaveBeenCalled();

    h.state.pingFails = false;
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.recovered",
      expect.objectContaining({ attempts: 1 }),
    );
    expect(h.watchdog.acknowledge()).toBe("none");

    h.state.pingFails = true;
    await h.watchdog.tick();
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.anything(),
    );
    expect(h.recovery.recover).toHaveBeenCalledTimes(2);
  });

  it("records every event in the history and prunes it after 30 days", async () => {
    const repo = {
      append: vi.fn(async () => undefined),
      prune: vi.fn(async () => 0),
    };
    const clock = new FakeClock();
    const h = setup({ history: watchdogHistory(repo, "s1", clock) });
    h.configure({ action: "notify", pingFailures: 1, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    h.watchdog.acknowledge();
    await flush();
    expect(repo.append).toHaveBeenNthCalledWith(1, "s1", "watchdog.unhealthy", {
      reason: "ping",
      detail: "1 pings in a row failed",
    });
    expect(repo.append).toHaveBeenNthCalledWith(
      2,
      "s1",
      "watchdog.acknowledged",
      { reason: "ping", attempts: 0 },
    );
    const [serverId, before] = repo.prune.mock.calls[0] as unknown as [
      string,
      Date,
    ];
    expect(serverId).toBe("s1");
    expect(clock.now() - before.getTime()).toBe(30 * 24 * 60 * 60_000);
  });

  it("keeps working when the history cannot be written", async () => {
    const h = setup({
      history: {
        record: vi.fn(async () => {
          throw new Error("db down");
        }),
      },
    });
    h.configure({ action: "notify", pingFailures: 1, offlineSec: 0 });
    h.state.pingFails = true;
    await h.watchdog.tick();
    await flush();
    expect(h.emit).toHaveBeenCalledWith(
      "watchdog.unhealthy",
      expect.anything(),
    );
  });
});
