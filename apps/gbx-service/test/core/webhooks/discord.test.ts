import { describe, expect, it } from "vitest";
import {
  escapeMarkdown,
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

  it("truncates Discord limits and unknown payload JSON", () => {
    const message = toDiscordMessage(
      payload("future.event", { x: "a".repeat(5000) }),
    );
    expect(message.embeds[0].description).toHaveLength(4096);
    expect(message.embeds[0].title).toBe("future.event");
    expect(message.embeds[0].footer.text).toBe("Server");
  });
});
