import {
  buildLeaderboard,
  LEADERBOARD_LIMIT,
  modeLabel,
  RECORDS_LIMIT,
  topRecords,
  toPublicPlayers,
} from "@/lib/public-status";
import { createEmptyLiveInfo, type PlayerInfo } from "@tmcontrolpanel/shared";
import { describe, expect, it } from "vitest";

describe("buildLeaderboard", () => {
  it("sorts time attack by time and places no-time players last", () => {
    const info = createEmptyLiveInfo();
    info.type = "timeattack";
    info.players = {
      slow: {
        name: "Slow",
        bestTime: 300,
        matchPoints: 0,
        connected: true,
      } as never,
      none: {
        name: "None",
        bestTime: -1,
        matchPoints: 0,
        connected: true,
      } as never,
      fast: {
        name: "Fast",
        bestTime: 100,
        matchPoints: 0,
        connected: true,
      } as never,
    };
    const rows = buildLeaderboard(info).rows;
    expect(rows.map((row) => row.name)).toEqual(["Fast", "Slow", "None"]);
    expect(rows[2].bestTime).toBe(-1);
  });

  it("sorts rounds by points, limits teams to team modes, and caps rows", () => {
    const info = createEmptyLiveInfo();
    info.type = "rounds";
    info.players = {
      a: { name: "A", bestTime: 200, matchPoints: 1, connected: true } as never,
      b: { name: "B", bestTime: 300, matchPoints: 5, connected: true } as never,
    };
    info.teams = { 0: { id: 0, name: "Red", matchPoints: 5 } as never };
    expect(buildLeaderboard(info).rows.map((row) => row.name)).toEqual([
      "B",
      "A",
    ]);
    expect(buildLeaderboard(info).teams).toBeNull();
    info.type = "teams";
    expect(buildLeaderboard(info).teams).toEqual([{ name: "Red", points: 5 }]);
    info.type = "tmwt";
    expect(buildLeaderboard(info).teams).toHaveLength(1);

    info.type = "timeattack";
    info.players = Object.fromEntries(
      Array.from({ length: LEADERBOARD_LIMIT + 5 }, (_, i) => [
        String(i),
        { name: `P${i}`, bestTime: i + 1, matchPoints: 0, connected: true },
      ]),
    ) as never;
    expect(buildLeaderboard(info).rows).toHaveLength(LEADERBOARD_LIMIT);
  });
});

describe("topRecords", () => {
  it("keeps each login's best valid time and uses login when name is missing", () => {
    const rows = topRecords([
      { login: "x", time: 100, createdAt: new Date(1), nickName: null },
      { login: "x", time: 200, createdAt: new Date(2), nickName: "X" },
      { login: null, time: 50, createdAt: new Date(3), nickName: "No login" },
      { login: "zero", time: 0, createdAt: new Date(4), nickName: "Zero" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("x");
    expect(rows[0].time).toBe(100);
  });

  it("caps records", () => {
    const rows = topRecords(
      Array.from({ length: RECORDS_LIMIT + 3 }, (_, i) => ({
        login: `u${i}`,
        time: i + 1,
        createdAt: new Date(i),
        nickName: `User ${i}`,
      })),
    );
    expect(rows).toHaveLength(RECORDS_LIMIT);
  });
});

describe("toPublicPlayers", () => {
  it("uses the units digit of spectatorStatus", () => {
    const players: PlayerInfo[] = [
      { login: "a", nickName: "A", playerId: 1, spectatorStatus: 0, teamId: 0 },
      {
        login: "b",
        nickName: "B",
        playerId: 2,
        spectatorStatus: 11,
        teamId: 0,
      },
    ];
    expect(toPublicPlayers(players).map((player) => player.spectator)).toEqual([
      false,
      true,
    ]);
  });
});

describe("modeLabel", () => {
  it("labels known scripts and tidies custom script paths", () => {
    expect(modeLabel("Trackmania/TM_Teams_Online.Script.txt")).toBe("Teams");
    expect(modeLabel("trackmania/tm_rounds_online.script.txt")).toBe("Rounds");
    expect(modeLabel("Custom/Sub/TM_MyCup_Online.Script.txt")).toBe("MyCup");
  });
});

describe("buildLeaderboard with partial live state", () => {
  it("defaults missing points and times instead of dropping them", () => {
    const info = createEmptyLiveInfo();
    info.type = "rounds";
    info.players = {
      a: { login: "a", name: "A", connected: true } as never,
      b: { login: "b", name: "B", connected: true, matchPoints: 3 } as never,
    };
    const { rows } = buildLeaderboard(info);
    expect(rows.map((r) => [r.name, r.points, r.bestTime])).toEqual([
      ["B", 3, -1],
      ["A", 0, -1],
    ]);
  });
});
