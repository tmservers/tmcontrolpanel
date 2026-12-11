import { describe, expect, it, vi } from "vitest";
import {
  StaffCommands,
  type StaffRole,
} from "../../src/core/chat/staff-commands";
import { silentLogger } from "../fakes/logger";

function setup(
  assignedRole: StaffRole | null = null,
  online: string[] = [],
  names: Record<string, string> = {},
) {
  const call = vi.fn(async (..._args: unknown[]): Promise<any> => ({}));
  const reply = vi.fn(async () => {});
  const broadcast = vi.fn(async () => {});
  const setPaused = vi.fn(async (_paused: boolean) => {});
  const roles: Record<string, StaffRole | null> = { actor: assignedRole };
  const commands = new StaffCommands({
    gbx: { call },
    state: {
      activePlayers: online.map(
        (login) => ({ login, nickName: names[login] ?? login }) as never,
      ),
      findActivePlayer: (login: string) =>
        online.includes(login)
          ? ({ nickName: login.toUpperCase() } as never)
          : undefined,
    },
    log: silentLogger,
    role: async (login) => roles[login] ?? null,
    setPaused,
    reply,
    broadcast,
  });
  return { commands, call, reply, broadcast, roles, setPaused };
}

describe("staff chat commands", () => {
  it("pauses and resumes through setPaused for moderators", async () => {
    const h = setup("Moderator", ["actor"]);
    expect(await h.commands.dispatch("pause", [], "actor")).toBe(true);
    expect(await h.commands.dispatch("unpause", [], "actor")).toBe(true);
    expect(h.setPaused.mock.calls).toEqual([[true], [false]]);
    expect(h.broadcast).toHaveBeenCalledWith("ACTOR$z$s paused the match.");
    expect(h.broadcast).toHaveBeenCalledWith("ACTOR$z$s resumed the match.");
  });

  it("refuses //pause for players without a staff role", async () => {
    const h = setup(null);
    await h.commands.dispatch("pause", [], "actor");
    expect(h.setPaused).not.toHaveBeenCalled();
  });

  it("returns false for unknown names", async () => {
    const h = setup("Admin");
    expect(await h.commands.dispatch("wat", [], "actor")).toBe(false);
  });

  it("refuses non-staff without a GBX call", async () => {
    const h = setup();
    expect(await h.commands.dispatch("skip", [], "actor")).toBe(true);
    expect(h.reply).toHaveBeenCalledWith(
      "actor",
      "Only server moderators and admins can use //skip.",
    );
    expect(h.call).not.toHaveBeenCalled();
  });

  it("lets moderators skip and kick, broadcasting the kick", async () => {
    const h = setup("Moderator", ["target"]);
    expect(await h.commands.dispatch("skip", [], "actor")).toBe(true);
    expect(h.call).toHaveBeenCalledWith("NextMap");
    h.call.mockClear();
    await h.commands.dispatch("kick", ["target", "bad", "language"], "actor");
    expect(h.call).toHaveBeenCalledWith("Kick", "target", "bad language");
    expect(h.broadcast).toHaveBeenLastCalledWith(
      "actor$z$s kicked TARGET$z$s (bad language).",
    );
  });

  it.each(["ban", "unban"])("refuses moderators %s", async (name) => {
    const h = setup("Moderator");
    await h.commands.dispatch(name, ["target"], "actor");
    expect(h.call).not.toHaveBeenCalled();
  });

  it("prevents moderators from targeting admins", async () => {
    const h = setup("Moderator");
    h.roles.admin = "Admin";
    await h.commands.dispatch("kick", ["admin"], "actor");
    expect(h.reply).toHaveBeenCalledWith(
      "actor",
      "You can't use this on a server admin.",
    );
    expect(h.call).not.toHaveBeenCalled();
  });

  it.each(["kick", "mute"])("refuses offline %s targets", async (name) => {
    const h = setup("Moderator");
    await h.commands.dispatch(name, ["offline"], "actor");
    expect(h.reply).toHaveBeenCalledWith(
      "actor",
      "offline is not on the server.",
    );
    expect(h.call).not.toHaveBeenCalled();
  });

  describe("//spec by name", () => {
    const names = {
      l1: "$f00Fast$z Driver",
      l2: "Fast",
      l3: "Faster",
      l4: "l1",
    };
    const spec = async (query: string, role: StaffRole = "Moderator") => {
      const h = setup(role, Object.keys(names), names);
      await h.commands.dispatch("spec", query.split(" "), "actor");
      return h;
    };

    it.each([
      ["a name with spaces and formatting", "fast driver", "l1"],
      ["an exact name over partial matches", "FAST", "l2"],
      ["a unique part of a name", "driv", "l1"],
      ["a login over someone's name", "l1", "l1"],
    ])("matches %s", async (_case, query, login) => {
      const h = await spec(query);
      expect(h.call).toHaveBeenCalledWith("ForceSpectator", login, 3);
    });

    it("lists the matches instead of guessing", async () => {
      const h = await spec("fas");
      expect(h.call).not.toHaveBeenCalled();
      expect(h.reply).toHaveBeenCalledWith(
        "actor",
        'Several players match "fas": Fast Driver (l1), Fast (l2), Faster (l3). Use the full name or login.',
      );
    });

    it.each(["nobody", "$z"])("refuses %s without a match", async (query) => {
      const h = await spec(query);
      expect(h.call).not.toHaveBeenCalled();
      expect(h.reply).toHaveBeenCalledWith(
        "actor",
        `No player found for "${query}".`,
      );
    });

    it("still protects admins found by name", async () => {
      const h = setup("Moderator", Object.keys(names), names);
      h.roles.l1 = "Admin";
      await h.commands.dispatch("spec", ["fast", "driver"], "actor");
      expect(h.call).not.toHaveBeenCalled();
      expect(h.reply).toHaveBeenCalledWith(
        "actor",
        "You can't use this on a server admin.",
      );
    });
  });

  it("lets admins ban an offline target", async () => {
    const h = setup("Admin");
    await h.commands.dispatch("ban", ["offline", "reason"], "actor");
    expect(h.call).toHaveBeenCalledWith("Ban", "offline", "reason");
  });

  it("shows usage when the login is missing", async () => {
    const h = setup("Moderator");
    await h.commands.dispatch("kick", [], "actor");
    expect(h.reply).toHaveBeenCalledWith(
      "actor",
      "Usage: //kick <login> [reason]",
    );
    expect(h.call).not.toHaveBeenCalled();
  });

  it("reports a GBX failure and still handles the command", async () => {
    const h = setup("Moderator");
    h.call.mockRejectedValue(new Error("failed"));
    expect(await h.commands.dispatch("skip", [], "actor")).toBe(true);
    expect(h.reply).toHaveBeenCalledWith("actor", "Could not complete //skip.");
  });
});
