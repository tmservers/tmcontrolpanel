import { describe, expect, it } from "vitest";
import {
  escapeMarkdown,
  formatDuration,
  formatRaceTime,
  stripTmFormatting,
  toDiscordMessage,
} from "../../../src/core/webhooks/discord";

const payload = (type: string, data: unknown) =>
  ({
    id: "id",
    type,
    occurredAt: "2025-01-01T00:00:00Z",
    server: { id: "srv", name: "Server" },
    data,
  }) as any;

describe("Discord webhook formatting", () => {
  it("strips Trackmania tags and escapes markdown", () => {
    expect(stripTmFormatting("$fffHello $$ $l[url]link$h[x]$o! ")).toBe(
      "Hello $ link! ",
    );
    expect(escapeMarkdown("a_*~`|>\\")).toBe("a\\_\\*\\~\\`\\|\\>\\\\");
  });

  it("formats race times", () => {
    expect(formatRaceTime(61234)).toBe("1:01.234");
    expect(formatRaceTime(9876)).toBe("0:09.876");
    expect(formatRaceTime(-1)).toBe("-");
    expect(formatRaceTime(0)).toBe("-");
  });

  it("renders standings and resolves the winning team", () => {
    const message = toDiscordMessage(
      payload("match.finished", {
        useTeams: true,
        winnerTeam: 2,
        winnerPlayer: "p1",
        teams: [{ id: 2, name: "$f00Red", points: 12 }],
        standings: [
          { rank: 1, login: "p1", name: "A*", points: 12, bestTime: 45123 },
        ],
      }),
    );
    expect(message.embeds[0]).toMatchObject({
      title: "Match finished",
      description: "**1.** A\\* — 12 pts (0:45.123)",
      fields: [
        { name: "Winner", value: "Red" },
        { name: "Teams", value: "Red — 12 pts" },
      ],
    });
  });

  it("renders record improvement", () => {
    const e = toDiscordMessage(
      payload("record.new", {
        name: "Driver",
        mapName: "Map",
        time: 45000,
        previousTime: 45123,
      }),
    ).embeds[0];
    expect(e.title).toBe("New server record");
    expect(e.description).toBe("Driver drove **0:45.000** on Map");
    expect(e.fields?.[0].value).toBe("-0.123");
  });

  it("renders map changes with the previous map when known", () => {
    let e = toDiscordMessage(
      payload("map.changed", {
        mapUid: "uid-2",
        mapName: "$f00Next",
        previousMapUid: "uid-1",
        previousMapName: "$0f0Old",
      }),
    ).embeds[0];
    expect(e).toMatchObject({
      title: "Map changed",
      description: "Next",
      fields: [{ name: "Previous map", value: "Old" }],
    });
    e = toDiscordMessage(
      payload("map.changed", {
        mapUid: "uid-2",
        mapName: null,
        previousMapUid: null,
        previousMapName: null,
      }),
    ).embeds[0];
    expect(e.description).toBe("uid-2");
    expect(e.fields).toBeUndefined();
  });

  it("truncates Discord limits and unknown payload JSON", () => {
    const message = toDiscordMessage(
      payload("future.event", { x: "a".repeat(5000) }),
    );
    expect(message.embeds[0].description).toHaveLength(4096);
    expect(message.embeds[0].title).toBe("future.event");
    expect(message.embeds[0].footer.text).toBe("Server");
  });

  it("renders scheduled task failures and cloud power changes", () => {
    const task = toDiscordMessage(
      payload("scheduled_task.failed", {
        name: "$f00Restart",
        type: "restart_map",
        error: "Not connected",
      }),
    ).embeds[0];
    expect(task).toMatchObject({
      title: "Scheduled task failed",
      description: "Not connected",
      fields: [{ name: "Task", value: "Restart" }, { name: "Type" }],
    });
    const cloud = toDiscordMessage(
      payload("cloud.machine.state_changed", {
        machineName: "eu-1",
        action: "off",
        status: "stopping",
        source: "schedule",
      }),
    ).embeds[0];
    expect(cloud.title).toBe("Cloud machine power change");
    expect(cloud.fields?.map((f) => f.value)).toEqual([
      "eu-1",
      "off",
      "stopping",
      "schedule",
    ]);
  });

  it("renders watchdog events", () => {
    const unhealthy = toDiscordMessage(
      payload("watchdog.unhealthy", {
        reason: "ping",
        detail: "3 pings failed",
      }),
    ).embeds[0];
    expect(unhealthy.title).toBe("Server unhealthy");
    expect(unhealthy.description).toBe(
      "The server stopped answering GBX calls",
    );

    const failed = toDiscordMessage(
      payload("watchdog.recovering", {
        action: "restart",
        reason: "offline",
        attempt: 2,
        maxAttempts: 3,
        ok: false,
        error: "SSH refused",
      }),
    ).embeds[0];
    expect(failed.color).toBe(0xe74c3c);
    expect(failed.fields?.map((f) => f.value)).toEqual([
      "Restart the server container",
      "2 / 3",
      "The server has been unreachable",
      "SSH refused",
    ]);

    const recovered = toDiscordMessage(
      payload("watchdog.recovered", { attempts: 1, downtimeMs: 252_000 }),
    ).embeds[0];
    expect(recovered.fields?.[1].value).toBe("4m 12s");

    const gaveUp = toDiscordMessage(
      payload("watchdog.gave_up", { reason: "playerStall", attempts: 3 }),
    ).embeds[0];
    expect(gaveUp.description).toContain("3 attempts");
  });

  it("formats durations", () => {
    expect(formatDuration(12_400)).toBe("12s");
    expect(formatDuration(3_840_000)).toBe("1h 4m");
  });
});
