import {
  GAME_MODE_SCRIPTS,
  type LiveInfo,
  type PlayerInfo,
  type PublicLeaderboard,
  type PublicStatusPlayer,
  type PublicStatusRecord,
} from "@tmcontrolpanel/shared";

// Pure shaping helpers for the public status page; nothing here may leak logins

export const LEADERBOARD_LIMIT = 50;
export const RECORDS_LIMIT = 10;
export const PLAYERS_LIMIT = 200;

const TEAM_MODES = new Set(["teams", "tmwt"]);

// Same rule as the public API: the units digit is the spectator flag
export function isSpectator(player: PlayerInfo): boolean {
  return player.spectatorStatus % 10 !== 0;
}

export function toPublicPlayers(players: PlayerInfo[]): PublicStatusPlayer[] {
  return players.slice(0, PLAYERS_LIMIT).map((player) => ({
    name: player.nickName,
    spectator: isSpectator(player),
  }));
}

export function buildLeaderboard(info: LiveInfo): PublicLeaderboard {
  const kind =
    info.type === "timeattack" || info.type === "" ? "time" : "points";
  const byTime = (a: number, b: number) =>
    (a > 0 ? a : Infinity) - (b > 0 ? b : Infinity);

  // Live state can lack fields for players that haven't driven yet
  const players = Object.values(info.players).map((player) => ({
    ...player,
    name: player.name ?? "",
    bestTime: player.bestTime ?? -1,
    matchPoints: player.matchPoints ?? 0,
  }));

  const rows = players
    // Players who left still count once they have a time or points
    .filter(
      (player) =>
        player.connected !== false ||
        player.bestTime > 0 ||
        player.matchPoints > 0,
    )
    .sort((a, b) =>
      kind === "time"
        ? byTime(a.bestTime, b.bestTime) || a.name.localeCompare(b.name)
        : b.matchPoints - a.matchPoints ||
          byTime(a.bestTime, b.bestTime) ||
          a.name.localeCompare(b.name),
    )
    .slice(0, LEADERBOARD_LIMIT)
    .map((player, index) => ({
      rank: index + 1,
      name: player.name,
      bestTime: player.bestTime > 0 ? player.bestTime : -1,
      points: player.matchPoints,
      team: TEAM_MODES.has(info.type) ? (player.team ?? null) : null,
    }));

  const teams =
    TEAM_MODES.has(info.type) && info.teams
      ? Object.values(info.teams)
          .sort((a, b) => a.id - b.id)
          .map((team) => ({ name: team.name, points: team.matchPoints }))
      : null;

  return { kind, isWarmUp: info.isWarmUp, teams, rows };
}

export interface RecordRow {
  login: string | null;
  time: number;
  createdAt: Date;
  nickName: string | null;
}

// Best time per player, fastest first; rows must already be sorted by time ascending
export function topRecords(rows: RecordRow[]): PublicStatusRecord[] {
  const seen = new Set<string>();
  const result: PublicStatusRecord[] = [];
  for (const row of rows) {
    if (row.time <= 0 || !row.login || seen.has(row.login)) continue;
    seen.add(row.login);
    result.push({
      rank: result.length + 1,
      name: row.nickName ?? row.login,
      time: row.time,
      drivenAt: row.createdAt.toISOString(),
    });
    if (result.length >= RECORDS_LIMIT) break;
  }
  return result;
}

// Matches store the mode script path; show its label, or a tidied file name for custom scripts
export function modeLabel(script: string): string {
  const known = GAME_MODE_SCRIPTS.find(
    (entry) => entry.file.toLowerCase() === script.toLowerCase(),
  );
  if (known) return known.label;
  const base = script.split(/[\\/]/).pop() ?? script;
  return (
    base.replace(/\.Script\.txt$/i, "").replace(/^TM_|_Online$/gi, "") || script
  );
}
