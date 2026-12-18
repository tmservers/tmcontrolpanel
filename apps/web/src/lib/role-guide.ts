// Plain-language summary of what each server/group role allows; keep in sync with routes/index.ts and staff-commands.ts

export type RoleName = "Member" | "Moderator" | "Admin";

export type RoleSummary = {
  role: RoleName;
  tagline: string;
  can: string[];
  inGame?: string[];
};

export const SERVER_ROLE_GUIDE: RoleSummary[] = [
  {
    role: "Member",
    tagline: "Can look, cannot change anything.",
    can: [
      "Open the server and see its dashboard",
      "Watch the Live view and see who is online",
      "Browse records and match results",
      "Ask Codriver about the server (experimental)",
    ],
  },
  {
    role: "Moderator",
    tagline:
      "Runs matches and keeps players in line. For referees and chat moderators.",
    can: [
      "Kick, ban, mute and spectate players",
      "Skip, restart, pause and end rounds, plus other live match controls",
      "Manage maps and the jukebox, add maps from TMX and Nadeo",
      "Change game and script settings",
      "Send chat messages to the server",
      "Export and delete recorded matches",
    ],
    inGame: [
      "//skip, //res, //pause, //unpause, //endround",
      "//kick, //mute, //unmute, //spec",
    ],
  },
  {
    role: "Admin",
    tagline: "Full control over the server. Only for people you trust with it.",
    can: [
      "Server settings and the Advanced page (raw commands, fake players, UI modules)",
      "Install and configure plugins and the server controller",
      "Browse and upload files, including bulk map uploads",
      "Snapshots, scheduled tasks and the health watchdog",
      "Status page, webhooks and API keys",
      "Read the audit log of the server",
    ],
    inGame: ["//ban, //unban"],
  },
];

export const GROUP_ROLE_GUIDE: RoleSummary[] = [
  {
    role: "Member",
    tagline: "Member role on every server in the group.",
    can: ["The group's servers show up in their server switcher"],
  },
  {
    role: "Moderator",
    tagline: "Moderator role on every server in the group.",
    can: [
      "See the group under Admin → Groups",
      "Manage the group's shared ban list",
    ],
  },
  {
    role: "Admin",
    tagline: "Admin role on every server in the group.",
    can: [
      "Edit the group: name, servers, members and their roles",
      "Delete the group",
      "Group API keys and webhooks",
      "Read the audit log of the group",
    ],
  },
];
