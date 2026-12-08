import { describe, expect, it, vi } from "vitest";
import { CloudPowerTicker } from "../../src/core/cloud-power-ticker";
import { FakeClock, flush } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";

describe("cloud power ticker", () => {
  it("ticks after each interval and stops scheduling", async () => {
    const clock = new FakeClock();
    const tick = vi.fn(async () => ({ ok: true }));
    const ticker = new CloudPowerTicker({
      client: { tick },
      clock,
      log: silentLogger,
    });

    ticker.start();
    await flush();
    expect(tick).not.toHaveBeenCalled();
    await clock.advance(60_000);
    expect(tick).toHaveBeenCalledTimes(1);
    await clock.advance(60_000);
    expect(tick).toHaveBeenCalledTimes(2);
    ticker.stop();
    await clock.advance(120_000);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it("does not overlap pending ticks", async () => {
    const clock = new FakeClock();
    let finish!: (value: { ok: boolean }) => void;
    const tick = vi.fn(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          finish = resolve;
        }),
    );
    const ticker = new CloudPowerTicker({
      client: { tick },
      clock,
      log: silentLogger,
    });

    ticker.start();
    await clock.advance(60_000);
    await clock.advance(120_000);
    expect(tick).toHaveBeenCalledTimes(1);
    finish({ ok: true });
    await flush();
    await clock.advance(60_000);
    expect(tick).toHaveBeenCalledTimes(2);
    ticker.stop();
  });

  it("logs unsuccessful and thrown ticks and keeps running", async () => {
    const clock = new FakeClock();
    const warn = vi.spyOn(silentLogger, "warn");
    const tick = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "panel error" })
      .mockRejectedValueOnce(new Error("network error"));
    const ticker = new CloudPowerTicker({
      client: { tick },
      clock,
      log: silentLogger,
    });

    ticker.start();
    await clock.advance(60_000);
    await clock.advance(60_000);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(tick).toHaveBeenCalledTimes(2);
    ticker.stop();
    warn.mockRestore();
  });
});
