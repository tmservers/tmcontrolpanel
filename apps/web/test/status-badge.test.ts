import { renderStatusBadge } from "@/lib/status-badge";
import type { PublicStatus } from "@tmcontrolpanel/shared";
import { describe, expect, it } from "vitest";

const status = (overrides: Partial<PublicStatus> = {}): PublicStatus => ({
  name: "Server",
  online: true,
  map: null,
  mode: null,
  playerCount: 12,
  maxPlayers: 64,
  players: null,
  leaderboard: null,
  matches: null,
  records: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("renderStatusBadge", () => {
  it("renders online, offline, and missing states", () => {
    expect(renderStatusBadge(status())).toContain("online · 12/64");
    expect(renderStatusBadge(status({ maxPlayers: null }))).toContain(
      "online · 12",
    );
    expect(renderStatusBadge(status({ online: false }))).toContain("offline");
    expect(renderStatusBadge(null)).toContain("not found");
  });

  it("escapes text used in the title", () => {
    expect(renderStatusBadge(status({ name: '<&"' }))).toContain(
      "&lt;&amp;&quot;",
    );
  });
});
