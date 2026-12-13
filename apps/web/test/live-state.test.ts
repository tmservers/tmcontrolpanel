import { applyLiveMessage, initialLiveServerState } from "@/lib/live-state";
import { describe, expect, it } from "vitest";

const live = {
  currentMap: "map-a",
  mode: "Rounds",
  activeRound: { id: "round-1" },
  players: { alice: { login: "alice", score: 1 } },
  teams: { 1: { id: 1, score: 1 } },
} as any;

describe("applyLiveMessage", () => {
  it("sets live and map info when a match begins", () => {
    expect(
      applyLiveMessage(initialLiveServerState(), "beginMatch", { info: live }),
    ).toMatchObject({
      liveInfo: live,
      mapInfo: { map: "map-a", mode: "Rounds" },
    });
  });

  it("returns the same state for a checkpoint before live info exists", () => {
    const state = initialLiveServerState();
    expect(
      applyLiveMessage(state, "checkpoint", { round: { id: "next" } }),
    ).toBe(state);
  });

  it("replaces only the active round for a checkpoint", () => {
    const state = {
      ...initialLiveServerState(),
      liveInfo: live,
      mapInfo: { map: "map-a", mode: "Rounds" },
    };
    const next = applyLiveMessage(state, "checkpoint", {
      round: { id: "next" },
    });
    expect(next.liveInfo?.activeRound).toEqual({ id: "next" });
    expect(next.liveInfo?.players).toBe(live.players);
    expect(next.mapInfo).toBe(state.mapInfo);
  });

  it("updates the map on beginMap", () => {
    expect(
      applyLiveMessage(
        {
          ...initialLiveServerState(),
          mapInfo: { map: "old", mode: "Rounds" },
        },
        "beginMap",
        { mapUid: "new" },
      ).mapInfo?.map,
    ).toBe("new");
  });

  it("merges one player and one team", () => {
    const state = { ...initialLiveServerState(), liveInfo: live };
    const player = { login: "bob", score: 2 };
    const team = { id: 2, score: 3 };
    const withPlayer = applyLiveMessage(state, "playerUpdated", {
      round: player,
    });
    expect(withPlayer.liveInfo?.players).toEqual({
      alice: live.players.alice,
      bob: player,
    });
    expect(
      applyLiveMessage(withPlayer, "teamUpdated", { team }).liveInfo?.teams,
    ).toEqual({ 1: live.teams[1], 2: team });
  });

  it("prepends chat and caps messages at 500", () => {
    const messages = Array.from({ length: 500 }, (_, i) => ({
      id: i,
    })) as any[];
    const state = initialLiveServerState(messages);
    const chat = { id: "new" };
    const next = applyLiveMessage(state, "playerChat", { chat });
    expect(next.chatMessages).toHaveLength(500);
    expect(next.chatMessages[0]).toBe(chat);
    expect(next.chatMessages.at(-1)).toBe(messages[498]);
  });

  it("returns the same state for unknown message types", () => {
    const state = initialLiveServerState();
    expect(applyLiveMessage(state, "unknown", {})).toBe(state);
  });
});
