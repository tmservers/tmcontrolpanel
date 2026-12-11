import type { PlayerInfo } from "@tmcontrolpanel/shared";
import { stripTmTags } from "tmtags";
import type { GbxConnection } from "../gbx/connection";
import type { LiveState } from "../live/live-state";
import type { Logger } from "../logger";

export type StaffRole = "Admin" | "Moderator";

export interface StaffCommandInfo {
  usage: string;
  description: string;
  role: StaffRole;
}

// "//name" commands for server staff; plugin command names can't start with "/", so they never clash
export const STAFF_COMMANDS: Record<string, StaffCommandInfo> = {
  skip: {
    usage: "//skip",
    description: "skips to the next map",
    role: "Moderator",
  },
  res: {
    usage: "//res",
    description: "restarts the current map",
    role: "Moderator",
  },
  pause: {
    usage: "//pause",
    description: "pauses the match",
    role: "Moderator",
  },
  unpause: {
    usage: "//unpause",
    description: "resumes a paused match",
    role: "Moderator",
  },
  endround: {
    usage: "//endround",
    description: "ends the current round",
    role: "Moderator",
  },
  kick: {
    usage: "//kick <login> [reason]",
    description: "kicks a player from the server",
    role: "Moderator",
  },
  mute: {
    usage: "//mute <login>",
    description: "hides a player's chat messages",
    role: "Moderator",
  },
  unmute: {
    usage: "//unmute <login>",
    description: "shows a muted player's chat messages again",
    role: "Moderator",
  },
  spec: {
    usage: "//spec <name|login>",
    description: "moves a player to spectator",
    role: "Moderator",
  },
  ban: {
    usage: "//ban <login> [reason]",
    description: "bans a player until the server restarts",
    role: "Admin",
  },
  unban: {
    usage: "//unban <login>",
    description: "lifts a ban",
    role: "Admin",
  },
};

const RANK: Record<StaffRole, number> = { Moderator: 1, Admin: 2 };

export function hasStaffRole(role: StaffRole | null, needed: StaffRole) {
  return role !== null && RANK[role] >= RANK[needed];
}

const MAX_LISTED_MATCHES = 5;

const foldName = (name: string) =>
  stripTmTags(name).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

// Online players for a typed login or name: an exact login, then exact names, then partial ones
export function matchPlayers(
  players: PlayerInfo[],
  query: string,
): PlayerInfo[] {
  const byLogin = players.find((player) => player.login === query.trim());
  if (byLogin) return [byLogin];
  const wanted = foldName(query);
  if (!wanted) return [];
  const exact = players.filter((p) => foldName(p.nickName) === wanted);
  if (exact.length > 0) return exact;
  return players.filter((p) => foldName(p.nickName).includes(wanted));
}

export interface StaffCommandsOptions {
  gbx: Pick<GbxConnection, "call">;
  state: Pick<LiveState, "findActivePlayer" | "activePlayers">;
  log: Logger;
  // Goes through ServerCommands so live state tracks the pause
  setPaused(paused: boolean): Promise<void>;
  // Fails closed: null for errors and logins without a staff role
  role(login: string): Promise<StaffRole | null>;
  reply(login: string, message: string): Promise<void>;
  broadcast(message: string): Promise<void>;
}

// Native moderation commands that work without any plugin
export class StaffCommands {
  constructor(private readonly options: StaffCommandsOptions) {}

  // `name` is without the leading slashes; false when it isn't a staff command
  async dispatch(
    name: string,
    args: string[],
    login: string,
  ): Promise<boolean> {
    if (!Object.hasOwn(STAFF_COMMANDS, name)) return false;
    const info = STAFF_COMMANDS[name];
    const { reply } = this.options;
    const role = await this.options.role(login);
    if (!hasStaffRole(role, info.role)) {
      await reply(
        login,
        `Only server ${info.role === "Admin" ? "admins" : "moderators and admins"} can use //${name}.`,
      );
      return true;
    }
    try {
      await this.run(name, args, login, role!);
    } catch (error) {
      this.options.log.error(
        { err: error, command: name, login },
        "Staff command failed",
      );
      await reply(login, `Could not complete //${name}.`);
    }
    return true;
  }

  private async run(
    name: string,
    args: string[],
    login: string,
    role: StaffRole,
  ): Promise<void> {
    const { gbx, reply, broadcast } = this.options;
    const by = this.nick(login);
    const words = args.filter(Boolean);
    let [target = ""] = words;
    const rest = words.slice(1);
    const reason = rest.join(" ").trim();

    if (STAFF_COMMANDS[name].usage.includes("login>")) {
      if (!target) {
        await reply(login, `Usage: ${STAFF_COMMANDS[name].usage}`);
        return;
      }
      if (name === "spec") {
        // Names can contain spaces, so everything after the command is the name
        const player = await this.findTarget(words.join(" "), login);
        if (!player) return;
        target = player.login;
      }
      // Moderators can't act on admins
      if (role !== "Admin" && (await this.options.role(target)) === "Admin") {
        await reply(login, "You can't use this on a server admin.");
        return;
      }
      const online = ["kick", "mute"].includes(name);
      if (online && !this.options.state.findActivePlayer(target)) {
        await reply(login, `${target} is not on the server.`);
        return;
      }
    }
    const who = this.nick(target);
    const because = reason ? ` (${reason})` : "";

    switch (name) {
      case "skip":
        await gbx.call("NextMap");
        await broadcast(`${by}$z$s skipped the map.`);
        break;
      case "pause":
        await this.options.setPaused(true);
        await broadcast(`${by}$z$s paused the match.`);
        break;
      case "unpause":
        await this.options.setPaused(false);
        await broadcast(`${by}$z$s resumed the match.`);
        break;
      case "res":
        await gbx.call("RestartMap");
        await broadcast(`${by}$z$s restarted the map.`);
        break;
      case "endround":
        await gbx.call(
          "TriggerModeScriptEventArray",
          "Trackmania.ForceEndRound",
          [],
        );
        await broadcast(`${by}$z$s ended the round.`);
        break;
      case "kick":
        await gbx.call("Kick", target, reason);
        await broadcast(`${by}$z$s kicked ${who}$z$s${because}.`);
        break;
      case "mute":
        await gbx.call("Ignore", target);
        await broadcast(`${by}$z$s muted ${who}$z$s.`);
        break;
      case "unmute":
        await gbx.call("UnIgnore", target);
        await broadcast(`${by}$z$s unmuted ${who}$z$s.`);
        break;
      case "spec":
        // 3: forced to spectator, but the player may switch back
        await gbx.call("ForceSpectator", target, 3);
        await reply(login, `Moved ${who}$z$s to spectator.`);
        break;
      case "ban":
        await gbx.call("Ban", target, reason);
        await broadcast(`${by}$z$s banned ${who}$z$s${because}.`);
        break;
      case "unban":
        await gbx.call("UnBan", target);
        await reply(login, `Unbanned ${target}.`);
        break;
    }
  }

  // Replies and returns null unless exactly one online player matches
  private async findTarget(
    query: string,
    login: string,
  ): Promise<PlayerInfo | null> {
    const matches = matchPlayers(this.options.state.activePlayers, query);
    if (matches.length === 1) return matches[0];
    if (matches.length === 0) {
      await this.options.reply(login, `No player found for "${query}".`);
      return null;
    }
    const listed = matches
      .slice(0, MAX_LISTED_MATCHES)
      .map((player) => `${stripTmTags(player.nickName)} (${player.login})`)
      .join(", ");
    const more = matches.length - MAX_LISTED_MATCHES;
    await this.options.reply(
      login,
      `Several players match "${query}": ${listed}${more > 0 ? ` and ${more} more` : ""}. Use the full name or login.`,
    );
    return null;
  }

  private nick(login: string): string {
    return this.options.state.findActivePlayer(login)?.nickName || login;
  }
}
