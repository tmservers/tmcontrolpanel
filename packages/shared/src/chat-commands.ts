// Chat commands the panel answers itself, as typed in chat
export const BUILTIN_COMMANDS = [
  "/co",
  "/co+",
  "/commands",
  "/diagnostics",
  "/feedback",
  "/game",
  "/help",
  "/ping",
  "/plugins",
  "/status",
  "/sysinfo",
  "/uptime",
  "/version",
  "//ban",
  "//endround",
  "//kick",
  "//mute",
  "//pause",
  "//res",
  "//skip",
  "//spec",
  "//unban",
  "//unmute",
  "//unpause",
] as const;

export type BuiltinCommand = (typeof BUILTIN_COMMANDS)[number];

const ALIASES: Record<string, BuiltinCommand> = {
  "/ai": "/co",
  "/ai+": "/co+",
};

// Built-in commands each server controller registers too, apps and plugins it ships with included
const CONTROLLER_COMMANDS: Record<string, readonly BuiltinCommand[]> = {
  evosc: [
    "/help",
    "/version",
    "//ban",
    "//endround",
    "//kick",
    "//mute",
    "//res",
    "//skip",
    "//unmute",
  ],
  maniacontrol: [
    "/help",
    "/version",
    "//ban",
    "//endround",
    "//kick",
    "//mute",
    "//res",
    "//skip",
    "//unban",
    "//unmute",
  ],
  minicontrol: [
    "/help",
    "/version",
    "//ban",
    "//kick",
    "//res",
    "//skip",
    "//unban",
  ],
  pyplanet: [
    "/help",
    "/version",
    "//ban",
    "//endround",
    "//kick",
    "//mute",
    "//pause",
    "//res",
    "//skip",
    "//unban",
    "//unmute",
    "//unpause",
  ],
};

// The built-in commands that are off. `stored` is servers.disabledCommands: a list chosen by an
// admin, or null to follow the linked controller.
export function resolveDisabledCommands(
  stored: unknown,
  controllerType?: string | null,
): BuiltinCommand[] {
  if (Array.isArray(stored))
    return BUILTIN_COMMANDS.filter((command) => stored.includes(command));
  return controllerType && Object.hasOwn(CONTROLLER_COMMANDS, controllerType)
    ? [...CONTROLLER_COMMANDS[controllerType]]
    : [];
}

// `command` is as typed, e.g. "/ai" or "//pause"
export function isCommandDisabled(
  disabled: readonly BuiltinCommand[],
  command: string,
): boolean {
  const name = Object.hasOwn(ALIASES, command) ? ALIASES[command] : command;
  return (disabled as readonly string[]).includes(name);
}
