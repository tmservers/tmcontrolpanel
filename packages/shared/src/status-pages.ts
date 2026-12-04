import { z } from "zod";

// Sections a server admin can make public on the server's status page
export const STATUS_PAGE_SECTIONS = [
  "players",
  "leaderboard",
  "matches",
  "records",
] as const;
export type StatusPageSection = (typeof STATUS_PAGE_SECTIONS)[number];

export const STATUS_PAGE_SECTION_LABELS: Record<
  StatusPageSection,
  { label: string; description: string }
> = {
  players: {
    label: "Players",
    description: "Nicknames of the players who are online",
  },
  leaderboard: {
    label: "Live leaderboard",
    description: "Ranking, times and points of the current map or match",
  },
  matches: {
    label: "Recent matches",
    description: "The last recorded matches on this server",
  },
  records: {
    label: "Server records",
    description: "The best times driven on this server on the current map",
  },
};

// Unguessable public ID; the page URL is /status/<slug>
export const STATUS_PAGE_SLUG = /^[A-Za-z0-9_-]{16,64}$/;

export const statusPageSettingsSchema = z.object({
  enabled: z.boolean(),
  showPlayers: z.boolean(),
  showLeaderboard: z.boolean(),
  showMatches: z.boolean(),
  showRecords: z.boolean(),
});
export type StatusPageSettings = z.infer<typeof statusPageSettingsSchema>;

export const DEFAULT_STATUS_PAGE_SETTINGS: StatusPageSettings = {
  enabled: false,
  showPlayers: true,
  showLeaderboard: true,
  showMatches: true,
  showRecords: true,
};

export const STATUS_PAGE_SECTION_FIELDS: Record<
  StatusPageSection,
  keyof Omit<StatusPageSettings, "enabled">
> = {
  players: "showPlayers",
  leaderboard: "showLeaderboard",
  matches: "showMatches",
  records: "showRecords",
};

// Public payload: names only, no logins, account IDs or panel IDs.
// A section is null when it is not public; empty when public but nothing to show.
export interface PublicStatus {
  name: string;
  online: boolean;
  map: PublicStatusMap | null;
  mode: string | null;
  playerCount: number;
  maxPlayers: number | null;
  players: PublicStatusPlayer[] | null;
  leaderboard: PublicLeaderboard | null;
  matches: PublicStatusMatch[] | null;
  records: PublicStatusRecord[] | null;
  // ISO time the snapshot was taken; pages may be served from a short cache
  updatedAt: string;
}

export interface PublicStatusMap {
  name: string;
  author: string;
  // Map thumbnail when the panel knows the map; null otherwise
  thumbnailUrl: string | null;
  authorTime: number | null;
}

export interface PublicStatusPlayer {
  name: string;
  spectator: boolean;
}

export interface PublicLeaderboard {
  // "time" ranks by best time (Time Attack); "points" by match points
  kind: "time" | "points";
  isWarmUp: boolean;
  teams: { name: string; points: number }[] | null;
  rows: PublicLeaderboardRow[];
}

export interface PublicLeaderboardRow {
  rank: number;
  name: string;
  // Milliseconds; -1 when the player has no time
  bestTime: number;
  points: number;
  team: number | null;
}

export interface PublicStatusMatch {
  mode: string;
  mapName: string;
  playedAt: string;
}

export interface PublicStatusRecord {
  rank: number;
  name: string;
  // Milliseconds
  time: number;
  drivenAt: string;
}
