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
import { HOTKEY_ACTIONS, HotkeyActionId } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import {
  IconArrowLeft,
  IconChevronRight,
  IconServer,
  IconServerOff,
} from "@tabler/icons-react";
import { ServerInfo } from "@tmcontrolpanel/shared";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { HotkeyKeys, Kbd } from "./kbd";
import { getServerListGroups, getServerPages } from "./server-list";

// Values hold IDs, so only the keywords take part in the search
function filterByKeywords(_value: string, search: string, keywords?: string[]) {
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
        />
      )}
    </Dialog>
  );
}

function PaletteContent({
  mode,
  bindings,
  isActionAvailable,
  onRunAction,
  onNavigate,
}: {
  mode: PaletteMode;
  bindings: Record<HotkeyActionId, string | null>;
  isActionAvailable: (id: HotkeyActionId) => boolean;
  onRunAction: (id: HotkeyActionId) => void;
  onNavigate: (url: string) => void;
}) {
  const { data: session } = useSession();
  const { servers, loading } = useServers();
  const pathname = usePathname();
  const { selectedId: currentId } = useServerSwitcher();
  const currentPage = pathname.match(/^\/server\/[^/]+\/([^/]+)/)?.[1];

  const [serverId, setServerId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");

  const groups = useMemo(
    () => getServerListGroups(servers, session),
    [servers, session],
  );
  const server = serverId ? servers.find((s) => s.id === serverId) : undefined;
  const currentServer = currentId
    ? servers.find((s) => s.id === currentId)
    : undefined;

  const [returnTo, setReturnTo] = useState("");

  const openServer = (s: ServerInfo, itemValue: string) => {
    setReturnTo(itemValue);
    const pages = getServerPages(s, session);
    // Preselect the page you're on, so Enter keeps you on the same page type
    const same = pages.find(
      (p) => !p.disabled && p.url.split("/")[3] === currentPage,
    );
    const first = same ?? pages.find((p) => !p.disabled);
    setServerId(s.id);
    setSearch("");
    setSelected(first ? `page:${first.url}` : "");
  };

  // Runs the item behind a cmdk value; false when nothing matched
  const selectValue = (value: string): boolean => {
    const [kind, ...rest] = value.split(":");
    if (kind === "server") {
      const target = servers.find((s) => s.id === rest[rest.length - 1]);
      if (!target) return false;
      openServer(target, value);
      return true;
    }
    if (kind === "page") {
      const url = rest.join(":");
      const owner = server ?? currentServer;
      const page = owner
        ? getServerPages(owner, session).find((p) => p.url === url)
        : undefined;
      if (!page || page.disabled) return false;
      onNavigate(url);
      return true;
    }
    if (kind === "action") {
      const action = HOTKEY_ACTIONS.find(
        (a) => a.id.toLowerCase() === rest.join(":").toLowerCase(),
      );
      if (!action) return false;
      onRunAction(action.id);
      return true;
    }
    return false;
  };

  const back = () => {
    setServerId(null);
    setSearch("");
    setSelected(returnTo);
  };

  const title = server
    ? `Pages of ${server.name}`
    : mode === "servers"
      ? "Switch server"
      : "Command palette";
  const placeholder = server
    ? `Search pages of ${server.name}…`
    : mode === "servers"
      ? "Search servers…"
      : "Search actions, pages and servers…";

  const serverItems = (keyPrefix: string) =>
    groups.map((group) => (
      <CommandGroup key={`${keyPrefix}${group.id}`} heading={group.name}>
        {group.servers.map((s) => (
          <CommandItem
            key={s.id}
            value={`server:${group.id}:${s.id}`}
            keywords={[s.name, group.name]}
            onSelect={() => openServer(s, `server:${group.id}:${s.id}`)}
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
        onSelect={() => onNavigate(page.url)}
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

  const actions = HOTKEY_ACTIONS.filter(
    (a) => !HIDDEN_ACTIONS.has(a.id) && isActionAvailable(a.id),
  );

  return (
    <DialogContent
      data-hotkeys-palette
      showCloseButton={false}
      className="top-1/4 translate-y-0 overflow-hidden rounded-xl! p-0 sm:max-w-lg"
      onEscapeKeyDown={(e) => {
        // Esc steps back from a server's pages before it closes the palette
        if (server) {
          e.preventDefault();
          back();
        }
      }}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>
      <DialogDescription className="sr-only">
        Type to filter, use the arrow keys to move and Enter or Tab to open.
        {server && " Press Backspace on an empty search to go back."}
      </DialogDescription>
      <Command
        label={title}
        value={selected}
        onValueChange={setSelected}
        filter={filterByKeywords}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && server && search === "") {
            e.preventDefault();
            back();
          }
          // Tab picks the highlighted item, like Enter
          const plainTab =
            e.key === "Tab" &&
            !e.shiftKey &&
            !e.ctrlKey &&
            !e.altKey &&
            !e.metaKey;
          if (plainTab && selected && selectValue(selected)) e.preventDefault();
        }}
      >
        {server && (
          <div className="flex items-center gap-2 px-3 pt-2 text-xs">
            <button
              type="button"
              onClick={back}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <IconArrowLeft className="size-3.5" />
              <span>Servers</span>
            </button>
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
            <ServerIcon server={server} />
            <span className="min-w-0 flex-1 truncate font-medium">
              {server.name}
            </span>
            <StatusLabel server={server} />
          </div>
        )}
        <CommandInput
          value={search}
          onValueChange={setSearch}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus
        />
        <span className="sr-only" role="status" aria-live="polite">
          {server ? `Showing pages of ${server.name}` : title}
        </span>
        <CommandList className="max-h-96">
          <CommandEmpty>
            {loading ? "Loading servers…" : "No results found."}
          </CommandEmpty>

          {server ? (
            <CommandGroup heading="Pages">
              {pageItems(server, false)}
            </CommandGroup>
          ) : mode === "servers" ? (
            serverItems("")
          ) : (
            <>
              {actions.length > 0 && (
                <CommandGroup heading="Actions">
                  {actions.map((action) => (
                    <CommandItem
                      key={action.id}
                      value={`action:${action.id}`}
                      keywords={[action.label]}
                      onSelect={() => onRunAction(action.id)}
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
            <Kbd>Tab</Kbd> {server ? "open page" : "select"}
          </span>
          {server && (
            <span className="flex items-center gap-1">
              <Kbd>Backspace</Kbd> back
            </span>
          )}
          <span className="flex items-center gap-1">
            <Kbd>Esc</Kbd> {server ? "back" : "close"}
          </span>
        </div>
      </Command>
    </DialogContent>
  );
}
