import { STAFF_COMMANDS, hasStaffRole, type StaffRole } from "./staff-commands";

export type CommandKind = "panel" | "staff" | "plugin";

export interface CommandEntry {
  // As typed in chat, e.g. "/help", "//kick <login> [reason]", "/pause"
  usage: string;
  description: string;
  kind: CommandKind;
  // "Panel", "Moderator", "Admin" or the plugin name
  source: string;
}

export interface CommandCatalogInput {
  // Panel commands and their help text, e.g. { version: "...", game: "..." }
  native: Record<string, string>;
  // Registered plugin commands with the plugin id that owns them
  plugins: { name: string; owner: string }[];
  pluginName(pluginId: string): string;
  // The viewer's role; staff commands are hidden from everyone else
  role: StaffRole | null;
  // Built-in commands that are off, by name as typed, e.g. "//skip"
  isDisabled?(command: string): boolean;
}

// Everything a player can type, grouped as panel, staff, then plugin commands
export function listCommands(input: CommandCatalogInput): CommandEntry[] {
  const isOn = (command: string) => !input.isDisabled?.(command);
  const panel = Object.entries(input.native)
    .filter(([name]) => isOn(`/${name}`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, description]) => ({
      usage: `/${name}`,
      description,
      kind: "panel" as const,
      source: "Panel",
    }));
  const staff = Object.entries(STAFF_COMMANDS)
    .filter(
      ([name, info]) =>
        hasStaffRole(input.role, info.role) && isOn(`//${name}`),
    )
    .map(([, info]) => ({
      usage: info.usage,
      description: info.description,
      kind: "staff" as const,
      source: info.role,
    }));
  const seen = new Set<string>();
  const plugins = input.plugins
    .map(({ name, owner }) => ({ name, source: input.pluginName(owner) }))
    .filter(({ name, source }) => {
      const key = `${source}\n${name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        a.source.localeCompare(b.source) || a.name.localeCompare(b.name),
    )
    .map(({ name, source }) => ({
      usage: `/${name}`,
      description: "",
      kind: "plugin" as const,
      source,
    }));
  return [...panel, ...staff, ...plugins];
}
