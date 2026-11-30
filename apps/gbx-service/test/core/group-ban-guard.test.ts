import { describe, expect, it, vi } from "vitest";
import type { GbxConnection } from "../../src/core/gbx/connection";
import {
  GroupBanGuard,
  groupBanMessage,
} from "../../src/core/moderation/group-ban-guard";
import type { ActiveGroupBan, GroupBanRepository } from "../../src/core/ports";
import { FakeClock } from "../fakes/clock";

const permanentBan: ActiveGroupBan = {
  groupName: "Racers",
  reason: "cheating",
  expiresAt: null,
};

function makeGuard(
  options: {
    findActive?: GroupBanRepository["findActive"];
    findBannedLogins?: GroupBanRepository["findBannedLogins"];
    kick?: (...params: unknown[]) => Promise<unknown>;
  } = {},
) {
  const clock = new FakeClock();
  const log = {
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  };
  const repo: GroupBanRepository = {
    findActive: options.findActive ?? vi.fn(async () => null),
    findBannedLogins: options.findBannedLogins ?? vi.fn(async () => new Map()),
  };
  const call = vi.fn(options.kick ?? (async () => true));
  const gbx = { call } as unknown as GbxConnection;
  const guard = new GroupBanGuard({
    serverId: "server-1",
    repo,
    gbx,
    clock,
    log: log as never,
  });
  return { guard, repo, clock, call, log };
}

describe("groupBanMessage", () => {
  it("formats permanent, empty-reason, and expiring bans", () => {
    expect(groupBanMessage(permanentBan)).toBe(
      "You are banned from Racers: cheating",
    );
    expect(groupBanMessage({ ...permanentBan, reason: "" })).toBe(
      "You are banned from Racers",
    );
    expect(
      groupBanMessage({
        ...permanentBan,
        expiresAt: new Date("2030-04-05T16:07:00.000Z"),
      }),
    ).toBe("You are banned from Racers: cheating until 2030-04-05 16:07 UTC");
  });
});

describe("GroupBanGuard", () => {
  it("kicks a banned player with the group ban message and leaves others alone", async () => {
    const findActive = vi.fn(async (_serverId: string, login: string) =>
      login === "banned" ? permanentBan : null,
    );
    const { guard, call } = makeGuard({ findActive });

    await guard.checkPlayer("banned");
    await guard.checkPlayer("clear");

    expect(call).toHaveBeenCalledExactlyOnceWith(
      "Kick",
      "banned",
      "You are banned from Racers: cheating",
    );
  });

  it("kicks only banned logins and skips an empty batch lookup", async () => {
    const findBannedLogins = vi.fn<GroupBanRepository["findBannedLogins"]>(
      async () => new Map([["banned", permanentBan]]),
    );
    const { guard, call } = makeGuard({ findBannedLogins });

    await guard.checkPlayers(["banned", "clear"]);
    await guard.checkPlayers([]);

    expect(findBannedLogins).toHaveBeenCalledTimes(1);
    expect(findBannedLogins.mock.calls[0][1]).toEqual(["banned", "clear"]);
    expect(call).toHaveBeenCalledExactlyOnceWith(
      "Kick",
      "banned",
      "You are banned from Racers: cheating",
    );
  });

  it("passes the current clock time to repository lookups", async () => {
    const findActive = vi.fn(async () => null);
    const findBannedLogins = vi.fn(async () => new Map());
    const { guard, clock } = makeGuard({ findActive, findBannedLogins });
    const expectedNow = new Date(clock.now());

    await guard.checkPlayer("player");
    await guard.checkPlayers(["player"]);

    expect(findActive).toHaveBeenCalledWith("server-1", "player", expectedNow);
    expect(findBannedLogins).toHaveBeenCalledWith(
      "server-1",
      ["player"],
      expectedNow,
    );
  });

  it("swallows and logs repository and Kick errors", async () => {
    const repoError = new Error("repository unavailable");
    const findActive = vi.fn(async () => {
      throw repoError;
    });
    const kickError = new Error("connection lost");
    const { guard, log } = makeGuard({
      findActive,
      findBannedLogins: vi.fn(async () => new Map([["banned", permanentBan]])),
      kick: async () => {
        throw kickError;
      },
    });

    await expect(guard.checkPlayer("player")).resolves.toBeUndefined();
    await expect(guard.checkPlayers(["banned"])).resolves.toBeUndefined();

    expect(log.error).toHaveBeenCalledWith(
      { err: repoError, login: "player" },
      "Group ban check failed",
    );
    expect(log.debug).toHaveBeenCalledWith(
      { err: kickError, login: "banned" },
      "Could not kick player",
    );
  });
});
