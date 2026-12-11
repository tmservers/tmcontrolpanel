"use client";

import { useServerSwitcher } from "@/components/shell/navbar/server-switcher";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { queryKeys } from "@/lib/api-client/query";
import { HOTKEY_ACTIONS, HotkeyAction, HotkeyActionId } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import type { ModeScript } from "@/services/gbx/game";
import {
  IconArrowLeft,
  IconChevronRight,
  IconHistory,
  IconServer,
  IconServerOff,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { ServerInfo } from "@tmcontrolpanel/shared";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { HotkeyKeys, Kbd } from "./kbd";
import {
  CommandFlow,
  CommandFlowItems,
  findCommand,
  flowPlaceholder,
  flowTitle,
  isCommandAvailable,
  isInstantCommand,
  PALETTE_COMMANDS,
  PaletteCommand,
  previousFlow,
  runInstantCommand,
} from "./palette-commands";
import { useRecentItems } from "./recent-items";
import { getServerListGroups, getServerPages } from "./server-list";

// Loading and error rows always match, so they count as results
const ALWAYS_SHOWN = new Set(["status"]);

// Values hold IDs, so only the keywords take part in the search
function filterByKeywords(value: string, search: string, keywords?: string[]) {
  if (ALWAYS_SHOWN.has(value)) return 1;
  const haystack = (keywords ?? []).join(" ").toLowerCase();
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.every((t) => haystack.includes(t))) return 0;
  return haystack.startsWith(terms[0] ?? "") ? 1 : 0.5;
}

export type PaletteMode = "servers" | "commands";

// Actions that make no sense inside the palette itself
const HIDDEN_ACTIONS = new Set<HotkeyActionId>([
  "palette.commands",
  "palette.servers",
  "page.search",
]);

function ServerIcon({ server }: { server: ServerInfo }) {
  const Icon = server.isConnected ? IconServer : IconServerOff;
  return (
    <Icon
      className={cn(
        "size-3.5 shrink-0",
        server.isConnected ? "text-primary" : "text-destructive",
      )}
    />
  );
}

// Right-aligned end of a row; the slot also hides cmdk's spare check icon
function Trailing({ children }: { children: React.ReactNode }) {
  return (
    <span
      data-slot="command-shortcut"
      className="ml-auto flex shrink-0 items-center gap-2"
    >
      {children}
    </span>
  );
}

function StatusLabel({ server }: { server: ServerInfo }) {
  return (
    <span className="flex w-14 items-center gap-1.5 text-[10px] text-muted-foreground">
      <span
        aria-hidden
        className={
          server.isConnected
            ? "size-1.5 rounded-full bg-primary"
            : "size-1.5 rounded-full bg-destructive"
        }
      />
      {server.isConnected ? "Online" : "Offline"}
    </span>
  );
}

export function CommandPalette({
  open,
  mode,
  onOpenChange,
  bindings,
  isActionAvailable,
  onRunAction,
  onNavigate,
}: {
  open: boolean;
  mode: PaletteMode;
  onOpenChange: (open: boolean) => void;
  bindings: Record<HotkeyActionId, string | null>;
  isActionAvailable: (id: HotkeyActionId) => boolean;
  onRunAction: (id: HotkeyActionId) => void;
  onNavigate: (url: string) => void;
}) {
  // Remount per opening so search and step always start fresh
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <PaletteContent
          mode={mode}
          bindings={bindings}
          isActionAvailable={isActionAvailable}
          onRunAction={(id) => {
            onOpenChange(false);
            onRunAction(id);
          }}
          onNavigate={(url) => {
            onOpenChange(false);
            onNavigate(url);
          }}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Dialog>
  );
}

type RecentEntry =
  | { kind: "action"; raw: string; action: HotkeyAction }
  | {
      kind: "command";
      raw: string;
      command: PaletteCommand;
      server: ServerInfo;
    }
  | {
      kind: "page";
      raw: string;
      url: string;
      label: string;
      server: ServerInfo;
      icon?: React.ElementType;
    }
  | { kind: "server"; raw: string; server: ServerInfo };

function PaletteContent({
  mode,
  bindings,
  isActionAvailable,
  onRunAction,
  onNavigate,
  onClose,
}: {
  mode: PaletteMode;
  bindings: Record<HotkeyActionId, string | null>;
  isActionAvailable: (id: HotkeyActionId) => boolean;
  onRunAction: (id: HotkeyActionId) => void;
  onNavigate: (url: string) => void;
  onClose: () => void;
}) {
  const { data: session } = useSession();
  const { servers, loading } = useServers();
  const pathname = usePathname();
  const { selectedId: currentId } = useServerSwitcher();
  const currentPage = pathname.match(/^\/server\/[^/]+\/([^/]+)/)?.[1];
  const recent = useRecentItems();
  const queryClient = useQueryClient();

  const [serverId, setServerId] = useState<string | null>(null);
  const [flow, setFlow] = useState<CommandFlow | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  // Item to highlight again when stepping back to the previous list
  const [returnTo, setReturnTo] = useState<string[]>([]);

  const groups = useMemo(
    () => getServerListGroups(servers, session),
    [servers, session],
  );
  const server = serverId ? servers.find((s) => s.id === serverId) : undefined;
  const flowServer = flow
    ? servers.find((s) => s.id === flow.serverId)
    : undefined;
  const currentServer = currentId
    ? servers.find((s) => s.id === currentId)
    : undefined;

  // Value steps: Enter applies the typed value until an arrow key picks an item
  const submitRef = useRef<(() => void) | null>(null);
  const navigatedRef = useRef(false);

  if (!flow || !flowServer) submitRef.current = null;

  // Type of the picked script setting, cached by the previous step
  const settingType = flow?.setting
    ? queryClient
        .getQueryData<ModeScript>(queryKeys.modeScript(flow.serverId))
        ?.info.ParamDescs.find((d) => d.Name === flow.setting)?.Type
    : undefined;

  const changeSearch = (value: string) => {
    navigatedRef.current = false;
    if (submitRef.current) setSelected("");
    setSearch(value);
  };

  const pushStep = (itemValue: string, nextSelected = "") => {
    navigatedRef.current = false;
    setReturnTo((r) => [...r, itemValue]);
    setSearch("");
    setSelected(nextSelected);
  };

  const back = () => {
    navigatedRef.current = false;
    if (flow) setFlow(previousFlow(flow));
    else setServerId(null);
    setSearch("");
    setSelected(returnTo[returnTo.length - 1] ?? "");
    setReturnTo((r) => r.slice(0, -1));
  };
  const inStep = !!server || !!flow;

  const openServer = (s: ServerInfo, itemValue: string) => {
    const pages = getServerPages(s, session);
    // Preselect the page you're on, so Enter keeps you on the same page type
    const same = pages.find(
      (p) => !p.disabled && p.url.split("/")[3] === currentPage,
    );
    const first = same ?? pages.find((p) => !p.disabled);
    setServerId(s.id);
    pushStep(itemValue, first ? `page:${first.url}` : "");
  };

  const startCommand = (
    command: PaletteCommand,
    s: ServerInfo,
    itemValue: string,
  ) => {
    recent.remember(`command:${command.id}:${s.id}`);
    if (isInstantCommand(command.id)) {
      runTask(() => runInstantCommand(command.id, s.id));
      return;
    }
    setFlow({ command: command.id, serverId: s.id });
    pushStep(itemValue);
  };

  const goTo = (url: string) => {
    recent.remember(`page:${url}`);
    onNavigate(url);
  };

  const runAction = (id: HotkeyActionId) => {
    recent.remember(`action:${id}`);
    onRunAction(id);
  };

  // Closes the palette first, so toasts and dialogs show on the page
  const runTask = (task: () => Promise<void>) => {
    onClose();
    void task();
  };

  const recentEntries = useMemo(() => {
    const entries: RecentEntry[] = [];
    for (const raw of recent.items) {
      const [kind, ...rest] = raw.split(":");
      if (kind === "action") {
        const action = HOTKEY_ACTIONS.find((a) => a.id === rest.join(":"));
        if (
          action &&
          !HIDDEN_ACTIONS.has(action.id) &&
          isActionAvailable(action.id)
        ) {
          entries.push({ kind, raw, action });
        }
      } else if (kind === "command") {
        const command = findCommand(rest[0] ?? "");
        const s = servers.find((x) => x.id === rest[1]);
        if (command && s && isCommandAvailable(command, s, session)) {
          entries.push({ kind, raw, command, server: s });
        }
      } else if (kind === "page") {
        const url = rest.join(":");
        const s = servers.find((x) => x.id === url.split("/")[2]);
        const page = s && getServerPages(s, session).find((p) => p.url === url);
        if (s && page && !page.disabled) {
          entries.push({
            kind,
            raw,
            url,
            label: page.name,
            server: s,
            icon: page.icon,
          });
        }
      } else if (kind === "server") {
        const s = servers.find((x) => x.id === rest[0]);
        if (s) entries.push({ kind, raw, server: s });
      }
    }
    return entries;
  }, [recent.items, servers, session, isActionAvailable]);

  const title = flow
    ? flowTitle(flow)
    : server
      ? `Pages of ${server.name}`
      : mode === "servers"
        ? "Switch server"
        : "Command palette";
  const placeholder = flow
    ? flowPlaceholder(flow, settingType)
    : server
      ? `Search pages of ${server.name}…`
      : mode === "servers"
        ? "Search servers…"
        : "Search actions, pages and servers…";
  const stepServer = flowServer ?? server;

  const serverItems = (keyPrefix: string) =>
    groups.map((group) => (
      <CommandGroup key={`${keyPrefix}${group.id}`} heading={group.name}>
        {group.servers.map((s) => (
          <CommandItem
            key={s.id}
            value={`server:${group.id}:${s.id}`}
            keywords={[s.name, group.name]}
            onSelect={() => {
              recent.remember(`server:${s.id}`);
              openServer(s, `server:${group.id}:${s.id}`);
            }}
          >
            <ServerIcon server={s} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <Trailing>
              {s.id === currentId && (
                <span className="text-[10px] text-muted-foreground">
                  Current
                </span>
              )}
              <StatusLabel server={s} />
              <IconChevronRight aria-hidden className="text-muted-foreground" />
            </Trailing>
          </CommandItem>
        ))}
      </CommandGroup>
    ));

  const pageItems = (s: ServerInfo, withServerName: boolean) =>
    getServerPages(s, session).map((page) => (
      <CommandItem
        key={page.url}
        value={`page:${page.url}`}
        keywords={withServerName ? [page.name, s.name] : [page.name]}
        disabled={page.disabled}
        onSelect={() => goTo(page.url)}
      >
        {page.icon && <page.icon />}
        <span className="min-w-0 flex-1 truncate">
          {page.parent ? `${page.parent} › ${page.name}` : page.name}
        </span>
        {page.disabled && (
          <Trailing>
            <span className="text-[10px] text-muted-foreground">
              Unavailable while offline
            </span>
          </Trailing>
        )}
      </CommandItem>
    ));

  const commandItems = (s: ServerInfo, withServerName: boolean) => {
    const commands = PALETTE_COMMANDS.filter((c) =>
      isCommandAvailable(c, s, session),
    );
    if (commands.length === 0) return null;
    return (
      <CommandGroup
        heading={withServerName ? `Actions on ${s.name}` : "Actions"}
      >
        {commands.map((command) => (
          <CommandItem
            key={command.id}
            value={`command:${command.id}`}
            keywords={
              withServerName
                ? [command.label, ...command.keywords, s.name]
                : [command.label, ...command.keywords]
            }
            onSelect={() => startCommand(command, s, `command:${command.id}`)}
          >
            <command.icon />
            <span className="min-w-0 flex-1 truncate">{command.label}</span>
            {!isInstantCommand(command.id) && (
              <Trailing>
                <IconChevronRight
                  aria-hidden
                  className="text-muted-foreground"
                />
              </Trailing>
            )}
          </CommandItem>
        ))}
      </CommandGroup>
    );
  };

  const recentItem = (entry: RecentEntry) => {
    const value = `recent:${entry.raw}`;
    switch (entry.kind) {
      case "action":
        return (
          <CommandItem
            key={value}
            value={value}
            keywords={[entry.action.label]}
            onSelect={() => runAction(entry.action.id)}
          >
            <IconHistory className="text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              {entry.action.label}
            </span>
            <Trailing>
              <HotkeyKeys binding={bindings[entry.action.id]} />
            </Trailing>
          </CommandItem>
        );
      case "command":
        return (
          <CommandItem
            key={value}
            value={value}
            keywords={[entry.command.label, entry.server.name]}
            onSelect={() => startCommand(entry.command, entry.server, value)}
          >
            <entry.command.icon />
            <span className="min-w-0 flex-1 truncate">
              {entry.command.label}
            </span>
            <Trailing>
              <span className="max-w-32 truncate text-[10px] text-muted-foreground">
                {entry.server.name}
              </span>
              {!isInstantCommand(entry.command.id) && (
                <IconChevronRight
                  aria-hidden
                  className="text-muted-foreground"
                />
              )}
            </Trailing>
          </CommandItem>
        );
      case "page":
        return (
          <CommandItem
            key={value}
            value={value}
            keywords={[entry.label, entry.server.name]}
            onSelect={() => goTo(entry.url)}
          >
            {entry.icon ? (
              <entry.icon />
            ) : (
              <IconHistory className="text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
            <Trailing>
              <span className="max-w-32 truncate text-[10px] text-muted-foreground">
                {entry.server.name}
              </span>
            </Trailing>
          </CommandItem>
        );
      case "server":
        return (
          <CommandItem
            key={value}
            value={value}
            keywords={[entry.server.name]}
            onSelect={() => {
              recent.remember(entry.raw);
              openServer(entry.server, value);
            }}
          >
            <ServerIcon server={entry.server} />
            <span className="min-w-0 flex-1 truncate">{entry.server.name}</span>
            <Trailing>
              <StatusLabel server={entry.server} />
              <IconChevronRight aria-hidden className="text-muted-foreground" />
            </Trailing>
          </CommandItem>
        );
    }
  };

  const actions = HOTKEY_ACTIONS.filter(
    (a) => !HIDDEN_ACTIONS.has(a.id) && isActionAvailable(a.id),
  );

  return (
    <DialogContent
      data-hotkeys-palette
      showCloseButton={false}
      className="top-1/4 translate-y-0 overflow-hidden rounded-xl! p-0 sm:max-w-lg"
      onEscapeKeyDown={(e) => {
        // Esc steps back before it closes the palette
        if (inStep) {
          e.preventDefault();
          back();
        }
      }}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>
      <DialogDescription className="sr-only">
        Type to filter, use the arrow keys to move and Enter or Tab to open.
        {inStep && " Press Backspace on an empty search to go back."}
      </DialogDescription>
      <Command
        label={title}
        value={selected}
        onValueChange={(value) => {
          // Keep value steps unhighlighted until the user moves with the keys
          if (submitRef.current && !navigatedRef.current) return;
          setSelected(value);
        }}
        filter={filterByKeywords}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && inStep && search === "") {
            e.preventDefault();
            back();
            return;
          }
          if (
            ["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) ||
            (e.ctrlKey && ["n", "j", "p", "k"].includes(e.key))
          ) {
            navigatedRef.current = true;
          }
          const plainKey = !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
          const submitKey = plainKey && (e.key === "Enter" || e.key === "Tab");
          // Enter or Tab applies the typed value unless an item was picked
          if (submitKey && submitRef.current && !navigatedRef.current) {
            e.preventDefault();
            submitRef.current();
            return;
          }
          // Tab picks the highlighted item, like Enter
          if (!(plainKey && e.key === "Tab")) return;
          const item = e.currentTarget.querySelector<HTMLElement>(
            '[cmdk-item][data-selected="true"]:not([data-disabled="true"])',
          );
          if (item) {
            e.preventDefault();
            item.click();
          }
        }}
      >
        {inStep && stepServer && (
          <div className="flex items-center gap-2 px-3 pt-2 text-xs">
            <button
              type="button"
              onClick={back}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <IconArrowLeft className="size-3.5" />
              <span>Back</span>
            </button>
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
            <ServerIcon server={stepServer} />
            <span className="min-w-0 flex-1 truncate font-medium">
              {flow ? `${stepServer.name} › ${title}` : stepServer.name}
            </span>
            <StatusLabel server={stepServer} />
          </div>
        )}
        <CommandInput
          value={search}
          onValueChange={changeSearch}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus
        />
        <span className="sr-only" role="status" aria-live="polite">
          {flow && stepServer
            ? `${title} on ${stepServer.name}`
            : server
              ? `Showing pages of ${server.name}`
              : title}
        </span>
        <CommandList className="max-h-96">
          {/* Steps of a command render their own empty state */}
          {!flow && (
            <CommandEmpty>
              {loading ? "Loading servers…" : "No results found."}
            </CommandEmpty>
          )}

          {flow && flowServer ? (
            <CommandFlowItems
              flow={flow}
              server={flowServer}
              search={search}
              onRun={runTask}
              onStep={(next, itemValue) => {
                setFlow(next);
                pushStep(itemValue);
              }}
              onNavigate={goTo}
              submitRef={submitRef}
            />
          ) : server ? (
            <>
              <CommandGroup heading="Pages">
                {pageItems(server, false)}
              </CommandGroup>
              {commandItems(server, false)}
            </>
          ) : mode === "servers" ? (
            serverItems("")
          ) : (
            <>
              {search === "" && recentEntries.length > 0 && (
                <>
                  <CommandGroup heading="Recent">
                    {recentEntries.map(recentItem)}
                  </CommandGroup>
                  <CommandSeparator />
                </>
              )}
              {actions.length > 0 && (
                <CommandGroup heading="Shortcuts">
                  {actions.map((action) => (
                    <CommandItem
                      key={action.id}
                      value={`action:${action.id}`}
                      keywords={[action.label]}
                      onSelect={() => runAction(action.id)}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {action.label}
                      </span>
                      <Trailing>
                        <HotkeyKeys binding={bindings[action.id]} />
                      </Trailing>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {currentServer && (
                <>
                  <CommandSeparator />
                  {commandItems(currentServer, true)}
                  <CommandGroup heading={`Pages of ${currentServer.name}`}>
                    {pageItems(currentServer, true)}
                  </CommandGroup>
                </>
              )}
              {groups.length > 0 && <CommandSeparator />}
              {serverItems("cmd-")}
            </>
          )}
        </CommandList>
        <div
          aria-hidden
          className="flex flex-wrap items-center gap-3 border-t border-border/50 px-3 py-2 text-[10px] text-muted-foreground"
        >
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Enter</Kbd>
            <Kbd>Tab</Kbd> select
          </span>
          {inStep && (
            <span className="flex items-center gap-1">
              <Kbd>Backspace</Kbd> back
            </span>
          )}
          <span className="flex items-center gap-1">
            <Kbd>Esc</Kbd> {inStep ? "back" : "close"}
          </span>
        </div>
      </Command>
    </DialogContent>
  );
}
