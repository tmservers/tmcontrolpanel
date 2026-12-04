"use client";

import { reloadServerPlugins } from "@/actions/database/server-plugins";
import {
  loadMatchSettings,
  saveMatchSettings,
  setModeScriptSettings,
  setScriptName,
  setShowOpponents,
} from "@/actions/gbx/game";
import {
  runServerPluginCommand,
  setServerPluginEnabled,
} from "@/actions/plugins";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { getMatchSettings, getScripts } from "@/lib/api-client/filemanager";
import { getModeScript, getScriptName } from "@/lib/api-client/gbx";
import { getPalettePlugins } from "@/lib/api-client/plugins";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { generatePath, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions, routes } from "@/routes";
import type { ScriptParamDescs } from "@/types/gbx";
import {
  IconAdjustmentsAlt,
  IconDeviceFloppy,
  IconEye,
  IconFileSettings,
  IconRefresh,
  IconScriptPlus,
  IconSettings,
  IconTerminal2,
  IconToggleRight,
} from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ServerInfo } from "@tmcontrolpanel/shared";
import { Session } from "next-auth";
import { toast } from "sonner";

// Palette-only commands on a server; they take input in extra palette steps
export const PALETTE_COMMANDS = [
  {
    id: "game.scriptName",
    label: "Set mode script",
    keywords: ["script name", "mode", "game mode"],
    icon: IconScriptPlus,
    permission: routePermissions.servers.game.gameSettings,
    fileManager: true,
    connection: true,
  },
  {
    id: "game.scriptSetting",
    label: "Change a script setting",
    keywords: ["mode script settings", "S_"],
    icon: IconAdjustmentsAlt,
    permission: routePermissions.servers.game.scriptSettings,
    fileManager: false,
    connection: true,
  },
  {
    id: "game.loadMatchSettings",
    label: "Load match settings",
    keywords: ["matchsettings", "playlist", "file"],
    icon: IconFileSettings,
    permission: routePermissions.servers.game.gameSettings,
    fileManager: true,
    connection: true,
  },
  {
    id: "game.saveMatchSettings",
    label: "Save match settings",
    keywords: ["matchsettings", "playlist", "file"],
    icon: IconDeviceFloppy,
    permission: routePermissions.servers.game.gameSettings,
    fileManager: true,
    connection: true,
  },
  {
    id: "game.showOpponents",
    label: "Set show opponents",
    keywords: ["opponents", "ghosts"],
    icon: IconEye,
    permission: routePermissions.servers.game.gameSettings,
    fileManager: false,
    connection: true,
  },
  {
    id: "plugins.command",
    label: "Run a plugin command",
    keywords: ["plugin", "chat command"],
    icon: IconTerminal2,
    permission: routePermissions.servers.plugins,
    fileManager: false,
    connection: true,
  },
  {
    id: "plugins.toggle",
    label: "Turn a plugin on or off",
    keywords: ["plugin", "enable", "disable"],
    icon: IconToggleRight,
    permission: routePermissions.servers.plugins,
    fileManager: false,
    connection: false,
  },
  {
    id: "plugins.settings",
    label: "Open plugin settings",
    keywords: ["plugin", "configure", "config"],
    icon: IconSettings,
    permission: routePermissions.servers.plugins,
    fileManager: false,
    connection: true,
  },
  {
    id: "plugins.reload",
    label: "Reload plugins",
    keywords: ["plugin", "restart"],
    icon: IconRefresh,
    permission: routePermissions.servers.plugins,
    fileManager: false,
    connection: true,
  },
] as const;

// Commands that run straight away instead of opening a step
const INSTANT_COMMANDS = new Set<string>(["plugins.reload"]);

export type PaletteCommand = (typeof PALETTE_COMMANDS)[number];
export type PaletteCommandId = PaletteCommand["id"];

export function findCommand(id: string): PaletteCommand | undefined {
  return PALETTE_COMMANDS.find((c) => c.id === id);
}

export function isCommandAvailable(
  command: PaletteCommand,
  server: ServerInfo,
  session: Session | null,
): boolean {
  return (
    (!command.connection || server.isConnected) &&
    (!command.fileManager || !!server.hasFileManager) &&
    hasPermissionSync(session, [...command.permission], server.id)
  );
}

export interface CommandFlow {
  command: PaletteCommandId;
  serverId: string;
  // Picked script setting, for the value step
  setting?: string;
  // Picked plugin and its command, for the plugin command steps
  plugin?: { id: string; name: string };
  pluginCommand?: string;
}

export function isInstantCommand(id: PaletteCommandId) {
  return INSTANT_COMMANDS.has(id);
}

// The step before this one, null when leaving the command
export function previousFlow(flow: CommandFlow): CommandFlow | null {
  if (flow.setting) return { ...flow, setting: undefined };
  if (flow.pluginCommand) return { ...flow, pluginCommand: undefined };
  if (flow.plugin) return { ...flow, plugin: undefined };
  return null;
}

// One-shot commands; the palette is already closed when these run
export async function runInstantCommand(
  id: PaletteCommandId,
  serverId: string,
): Promise<void> {
  if (id === "plugins.reload") {
    await report(
      reloadServerPlugins(serverId),
      "Plugins reloaded",
      "Failed to reload plugins",
    );
  }
}

export function flowTitle(flow: CommandFlow): string {
  if (flow.setting) return `Set ${flow.setting}`;
  if (flow.plugin && flow.pluginCommand)
    return `${flow.plugin.name} › /${flow.pluginCommand}`;
  if (flow.plugin) return `${flow.plugin.name} commands`;
  return findCommand(flow.command)?.label ?? "Command";
}

export function flowPlaceholder(flow: CommandFlow): string {
  if (flow.setting) return `New value for ${flow.setting}…`;
  if (flow.pluginCommand) return "Arguments, separated by spaces (optional)…";
  if (flow.plugin) return `Search commands of ${flow.plugin.name}…`;
  switch (flow.command) {
    case "game.scriptName":
      return "Search scripts…";
    case "game.scriptSetting":
      return "Search script settings…";
    case "game.loadMatchSettings":
      return "Search match settings files…";
    case "game.saveMatchSettings":
      return "File name, such as matchlist.txt…";
    case "game.showOpponents":
      return "0 = no override, 1 = all, or a number…";
    case "plugins.command":
    case "plugins.toggle":
    case "plugins.settings":
    case "plugins.reload":
      return "Search plugins…";
  }
}

type Run = (task: () => Promise<void>) => void;

// Shared toast handling for a finished command
async function report(
  call: Promise<{ error?: string }>,
  success: string,
  failure: string,
) {
  try {
    const { error } = await call;
    if (error) throw new Error(error);
    toast.success(success);
    return true;
  } catch (err) {
    toast.error(failure, { description: getErrorMessage(err) });
    return false;
  }
}

// Typed-value items stay selectable, so Enter never falls through to the next item
const SUBMIT_CLASS = "data-invalid:text-muted-foreground";

function StatusItem({ children }: { children: React.ReactNode }) {
  return (
    <CommandItem value="status" disabled forceMount>
      <span className="text-muted-foreground">{children}</span>
    </CommandItem>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <span
      data-slot="command-shortcut"
      className="ml-auto max-w-40 shrink-0 truncate text-[10px] text-muted-foreground"
    >
      {children}
    </span>
  );
}

function opponentsLabel(count: number) {
  if (count === 0) return "Removed the opponents override";
  if (count === 1) return "Showing all opponents";
  return `Showing ${count} opponents`;
}

export function parseSettingValue(
  desc: ScriptParamDescs,
  raw: string,
): string | number | boolean | null {
  const value = raw.trim();
  switch (desc.Type) {
    case "boolean":
      return value === "true" || value === "1";
    case "int":
    case "integer":
      return /^-?\d+$/.test(value) ? Number(value) : null;
    case "real":
    case "float":
      return value !== "" && Number.isFinite(Number(value))
        ? Number(value)
        : null;
    default:
      return raw;
  }
}

export function CommandFlowItems({
  flow,
  server,
  search,
  onRun,
  onStep,
  onNavigate,
}: {
  flow: CommandFlow;
  server: ServerInfo;
  search: string;
  onRun: Run;
  // Moves to a deeper step; itemValue is highlighted again on the way back
  onStep: (next: CommandFlow, itemValue: string) => void;
  onNavigate: (url: string) => void;
}) {
  const queryClient = useQueryClient();
  const serverId = server.id;
  const command = flow.command;

  const scripts = useQuery({
    queryKey: queryKeys.scripts(serverId),
    queryFn: () => unwrap(getScripts(serverId), "GetScriptsError"),
    enabled: command === "game.scriptName",
  });
  const nextScript = useQuery({
    queryKey: queryKeys.scriptName(serverId),
    queryFn: async ({ signal }) =>
      (await unwrap(getScriptName(serverId, signal), "GetScriptNameError"))
        .NextValue,
    enabled: command === "game.scriptName",
  });
  const modeScript = useQuery({
    queryKey: queryKeys.modeScript(serverId),
    queryFn: ({ signal }) =>
      unwrap(getModeScript(serverId, signal), "GetModeScriptError"),
    enabled: command === "game.scriptSetting",
    staleTime: 0,
  });
  const matchSettings = useQuery({
    queryKey: queryKeys.matchSettings(serverId),
    queryFn: ({ signal }) =>
      unwrap(getMatchSettings(serverId, signal), "GetMatchSettingsError"),
    enabled:
      command === "game.loadMatchSettings" ||
      command === "game.saveMatchSettings",
    staleTime: 0,
  });

  const plugins = useQuery({
    queryKey: queryKeys.palettePlugins(serverId),
    queryFn: ({ signal }) =>
      unwrap(getPalettePlugins(serverId, signal), "GetPalettePluginsError"),
    enabled: command.startsWith("plugins."),
    staleTime: 0,
  });

  const typed = search.trim();

  if (command.startsWith("plugins.")) {
    if (plugins.isPending) return <StatusItem>Loading plugins…</StatusItem>;
    if (plugins.error)
      return <StatusItem>{getErrorMessage(plugins.error)}</StatusItem>;
    const list = plugins.data;

    if (command === "plugins.toggle") {
      if (list.length === 0)
        return <StatusItem>No plugins installed on this server</StatusItem>;
      return (
        <CommandGroup heading="Plugins">
          {list.map((plugin) => (
            <CommandItem
              key={plugin.pluginId}
              value={`plugin:${plugin.pluginId}`}
              keywords={[plugin.name]}
              onSelect={() =>
                onRun(async () => {
                  const ok = await report(
                    setServerPluginEnabled(
                      serverId,
                      plugin.pluginId,
                      !plugin.enabled,
                    ),
                    `${plugin.name} turned ${plugin.enabled ? "off" : "on"}`,
                    `Failed to turn ${plugin.name} ${plugin.enabled ? "off" : "on"}`,
                  );
                  if (ok) {
                    queryClient.invalidateQueries({
                      queryKey: queryKeys.palettePlugins(serverId),
                    });
                  }
                })
              }
            >
              <span className="min-w-0 flex-1 truncate">
                {plugin.enabled ? "Turn off" : "Turn on"} {plugin.name}
              </span>
              <Hint>{plugin.enabled ? "On" : "Off"}</Hint>
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    if (command === "plugins.settings") {
      const configurable = list.filter((p) => p.hasSettings);
      if (configurable.length === 0)
        return <StatusItem>No plugins with settings on this server</StatusItem>;
      return (
        <CommandGroup heading="Plugins">
          {configurable.map((plugin) => (
            <CommandItem
              key={plugin.pluginId}
              value={`plugin:${plugin.pluginId}`}
              keywords={[plugin.name]}
              onSelect={() =>
                onNavigate(
                  `${generatePath(routes.servers.plugins, { id: serverId })}?configure=${encodeURIComponent(plugin.pluginId)}`,
                )
              }
            >
              <span className="min-w-0 flex-1 truncate">{plugin.name}</span>
              {!plugin.enabled && <Hint>Off</Hint>}
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    // Run a plugin command: plugin, then command, then optional arguments
    if (!flow.plugin) {
      const withCommands = list.filter((p) => p.commands.length > 0);
      if (withCommands.length === 0)
        return <StatusItem>No plugins with commands on this server</StatusItem>;
      return (
        <CommandGroup heading="Plugins">
          {withCommands.map((plugin) => (
            <CommandItem
              key={plugin.pluginId}
              value={`plugin:${plugin.pluginId}`}
              keywords={[plugin.name, ...plugin.commands]}
              disabled={!plugin.enabled}
              onSelect={() =>
                onStep(
                  {
                    ...flow,
                    plugin: { id: plugin.pluginId, name: plugin.name },
                  },
                  `plugin:${plugin.pluginId}`,
                )
              }
            >
              <span className="min-w-0 flex-1 truncate">{plugin.name}</span>
              <Hint>
                {plugin.enabled
                  ? `${plugin.commands.length} command${plugin.commands.length === 1 ? "" : "s"}`
                  : "Off"}
              </Hint>
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    const plugin = list.find((p) => p.pluginId === flow.plugin?.id);
    if (!plugin || !plugin.enabled)
      return <StatusItem>This plugin is no longer available</StatusItem>;

    if (!flow.pluginCommand) {
      return (
        <CommandGroup heading="Commands">
          {plugin.commands.map((name) => (
            <CommandItem
              key={name}
              value={`plugin-command:${name}`}
              keywords={[name, `/${name}`]}
              onSelect={() =>
                onStep(
                  { ...flow, pluginCommand: name },
                  `plugin-command:${name}`,
                )
              }
            >
              <span className="min-w-0 flex-1 truncate">/{name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    const name = flow.pluginCommand;
    const args = typed.split(/\s+/).filter(Boolean);
    const tooLong = args.length > 20 || args.some((a) => a.length > 100);
    return (
      <CommandGroup heading={`Run /${name}`}>
        <CommandItem
          value="submit"
          forceMount
          data-invalid={tooLong || undefined}
          className={SUBMIT_CLASS}
          onSelect={() =>
            !tooLong &&
            onRun(async () => {
              await report(
                runServerPluginCommand(serverId, plugin.pluginId, name, args),
                `Ran /${name}`,
                `Failed to run /${name}`,
              );
            })
          }
        >
          <span className="min-w-0 flex-1 truncate font-mono">
            {tooLong
              ? "Up to 20 arguments of 100 characters"
              : `/${name}${args.length ? ` ${args.join(" ")}` : ""}`}
          </span>
          <Hint>Runs as you</Hint>
        </CommandItem>
      </CommandGroup>
    );
  }

  if (command === "game.scriptName") {
    if (scripts.isPending) return <StatusItem>Loading scripts…</StatusItem>;
    if (scripts.error)
      return <StatusItem>{getErrorMessage(scripts.error)}</StatusItem>;
    return (
      <CommandGroup heading="Scripts">
        {scripts.data.map((script) => (
          <CommandItem
            key={script}
            value={`script:${script}`}
            keywords={[script]}
            onSelect={() =>
              onRun(async () => {
                const ok = await report(
                  setScriptName(serverId, script),
                  `${script} loads on the next map`,
                  "Failed to set the mode script",
                );
                if (ok) {
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.scriptName(serverId),
                  });
                }
              })
            }
          >
            <span className="min-w-0 flex-1 truncate">{script}</span>
            {nextScript.data === script && <Hint>Next</Hint>}
          </CommandItem>
        ))}
      </CommandGroup>
    );
  }

  if (command === "game.scriptSetting") {
    if (modeScript.isPending)
      return <StatusItem>Loading script settings…</StatusItem>;
    if (modeScript.error)
      return <StatusItem>{getErrorMessage(modeScript.error)}</StatusItem>;
    const { info, settings } = modeScript.data;
    const descs = info.ParamDescs.filter((d) => d.Desc !== "<hidden>");

    if (!flow.setting) {
      return (
        <CommandGroup heading={`Settings of ${info.Name.split("/").pop()}`}>
          {descs.map((desc) => (
            <CommandItem
              key={desc.Name}
              value={`setting:${desc.Name}`}
              keywords={[desc.Name, desc.Desc]}
              onSelect={() =>
                onStep({ ...flow, setting: desc.Name }, `setting:${desc.Name}`)
              }
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{desc.Name}</span>
                <span className="truncate text-[10px] text-muted-foreground">
                  {desc.Desc}
                </span>
              </span>
              <Hint>{String(settings[desc.Name] ?? desc.Default)}</Hint>
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    const desc = descs.find((d) => d.Name === flow.setting);
    if (!desc) return <StatusItem>This setting no longer exists</StatusItem>;
    const current = settings[desc.Name];

    const apply = (value: string | number | boolean) =>
      onRun(async () => {
        const ok = await report(
          setModeScriptSettings(serverId, { [desc.Name]: value }),
          `${desc.Name} set to ${String(value)}`,
          `Failed to update ${desc.Name}`,
        );
        if (ok) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.modeScript(serverId),
          });
        }
      });

    if (desc.Type === "boolean") {
      return (
        <CommandGroup heading={desc.Desc}>
          {[true, false].map((value) => (
            <CommandItem
              key={String(value)}
              value={`bool:${value}`}
              keywords={[value ? "on true yes enable" : "off false no disable"]}
              onSelect={() => apply(value)}
            >
              <span className="min-w-0 flex-1 truncate">
                {value ? "On" : "Off"}
              </span>
              {current === value && <Hint>Current</Hint>}
            </CommandItem>
          ))}
        </CommandGroup>
      );
    }

    const parsed = parseSettingValue(desc, search);
    const defaultValue = parseSettingValue(desc, desc.Default);
    return (
      <CommandGroup heading={desc.Desc}>
        <CommandItem
          value="submit"
          forceMount
          data-invalid={typed === "" || parsed === null || undefined}
          className={SUBMIT_CLASS}
          onSelect={() => typed !== "" && parsed !== null && apply(parsed)}
        >
          <span className="min-w-0 flex-1 truncate">
            {typed === ""
              ? `Type a ${desc.Type} value`
              : parsed === null
                ? `"${typed}" is not a valid ${desc.Type}`
                : `Set to ${String(parsed)}`}
          </span>
          <Hint>Current: {String(current ?? desc.Default)}</Hint>
        </CommandItem>
        {defaultValue !== null && (
          <CommandItem
            value="default"
            keywords={["default", "reset", desc.Default]}
            onSelect={() => apply(defaultValue)}
          >
            <span className="min-w-0 flex-1 truncate">
              Reset to default ({desc.Default})
            </span>
          </CommandItem>
        )}
      </CommandGroup>
    );
  }

  if (command === "game.loadMatchSettings") {
    if (matchSettings.isPending)
      return <StatusItem>Loading match settings files…</StatusItem>;
    if (matchSettings.error)
      return <StatusItem>{getErrorMessage(matchSettings.error)}</StatusItem>;
    if (matchSettings.data.length === 0)
      return <StatusItem>No match settings files found</StatusItem>;
    return (
      <CommandGroup heading="Match settings files">
        {matchSettings.data.map((file) => (
          <CommandItem
            key={file}
            value={`file:${file}`}
            keywords={[file]}
            onSelect={() =>
              onRun(async () => {
                await report(
                  loadMatchSettings(serverId, `MatchSettings/${file}`),
                  `Loaded ${file}`,
                  "Failed to load match settings",
                );
              })
            }
          >
            <span className="min-w-0 flex-1 truncate">{file}</span>
          </CommandItem>
        ))}
      </CommandGroup>
    );
  }

  if (command === "game.saveMatchSettings") {
    const save = (file: string) =>
      onRun(async () => {
        const ok = await report(
          saveMatchSettings(serverId, `MatchSettings/${file}`),
          `Saved ${file}`,
          "Failed to save match settings",
        );
        if (ok) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.matchSettings(serverId),
          });
        }
      });
    const existing = matchSettings.data ?? [];
    return (
      <>
        <CommandGroup heading="New file">
          <CommandItem
            value="submit"
            forceMount
            data-invalid={typed === "" || undefined}
            className={SUBMIT_CLASS}
            onSelect={() => typed && save(typed)}
          >
            <span className="min-w-0 flex-1 truncate">
              {typed === ""
                ? "Type a file name"
                : existing.includes(typed)
                  ? `Overwrite ${typed}`
                  : `Save as ${typed}`}
            </span>
          </CommandItem>
        </CommandGroup>
        {existing.length > 0 && (
          <CommandGroup heading="Overwrite an existing file">
            {existing.map((file) => (
              <CommandItem
                key={file}
                value={`file:${file}`}
                keywords={[file]}
                onSelect={() => save(file)}
              >
                <span className="min-w-0 flex-1 truncate">{file}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </>
    );
  }

  // Show opponents
  const count = /^\d+$/.test(typed) ? Number(typed) : null;
  return (
    <CommandGroup heading="Show opponents">
      <CommandItem
        value="submit"
        forceMount
        data-invalid={count === null || undefined}
        className={SUBMIT_CLASS}
        onSelect={() =>
          count !== null &&
          onRun(async () => {
            await report(
              setShowOpponents(serverId, count),
              opponentsLabel(count),
              "Failed to update show opponents",
            );
          })
        }
      >
        <span className="min-w-0 flex-1 truncate">
          {typed === ""
            ? "Type 0 for no override, 1 for all, or a number of opponents"
            : count === null
              ? `"${typed}" is not a whole number`
              : count === 0
                ? "Remove the opponents override"
                : count === 1
                  ? "Show all opponents"
                  : `Show ${count} opponents`}
        </span>
      </CommandItem>
    </CommandGroup>
  );
}
