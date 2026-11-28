import { describe, expect, it, vi } from "vitest";
import {
  runScheduledAction,
  type ScheduledActionTarget,
} from "../../src/core/server/scheduled-actions";

function target(connected = true) {
  const t = {
    gbx: { call: vi.fn(async (..._args: unknown[]) => true as any) },
    commands: {
      loadMatchSettings: vi.fn(async (_filename: string) => undefined),
      sendChat: vi.fn(async (_message: string) => undefined),
    },
    connected: () => connected,
  };
  return t satisfies ScheduledActionTarget;
}

const at = new Date("2026-11-28T04:05:00Z");

describe("runScheduledAction", () => {
  it("refuses to run while the server is offline", async () => {
    const t = target(false);
    await expect(
      runScheduledAction(t, { type: "restartMap", params: {} }, at),
    ).rejects.toThrow("Server is not connected");
    expect(t.gbx.call).not.toHaveBeenCalled();
  });

  it("restarts the map and sends chat", async () => {
    const t = target();
    await runScheduledAction(t, { type: "restartMap", params: {} }, at);
    await runScheduledAction(
      t,
      { type: "chatMessage", params: { message: "hi" } },
      at,
    );
    expect(t.gbx.call).toHaveBeenCalledWith("RestartMap");
    expect(t.commands.sendChat).toHaveBeenCalledWith("hi");
  });

  it("loads matchsettings through the server commands", async () => {
    const t = target();
    const details = await runScheduledAction(
      t,
      {
        type: "loadMatchSettings",
        params: { filename: "MatchSettings/a.txt" },
      },
      at,
    );
    expect(t.commands.loadMatchSettings).toHaveBeenCalledWith(
      "MatchSettings/a.txt",
    );
    expect(details).toEqual({ filename: "MatchSettings/a.txt" });
  });

  it("expands the export filename from the scheduled time", async () => {
    const t = target();
    const details = await runScheduledAction(
      t,
      {
        type: "saveMatchSettings",
        params: { filename: "MatchSettings/export-{date}-{time}.txt" },
      },
      at,
    );
    expect(t.gbx.call).toHaveBeenCalledWith(
      "SaveMatchSettings",
      "MatchSettings/export-2026-11-28-0405.txt",
    );
    expect(details).toEqual({
      filename: "MatchSettings/export-2026-11-28-0405.txt",
    });
  });
});
