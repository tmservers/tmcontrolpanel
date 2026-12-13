"use client";

import { nextMap, pauseMatch, restartMap } from "@/actions/gbx/game";
import ConfirmModal from "@/components/modals/confirm-modal";
import { useServerSwitcher } from "@/components/shell/navbar/server-switcher";
import { useSidebar } from "@/components/ui/sidebar";
import { useHotkeySettings } from "@/hooks/use-hotkey-settings";
import { getPauseState } from "@/lib/api-client/gbx";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import {
  comboFromEvent,
  hasCommandModifier,
  HotkeyActionId,
  KeyCombo,
  matchSequence,
  resolveBindings,
} from "@/lib/hotkeys";
import { generatePath, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { routePermissions, routes } from "@/routes";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { CommandPalette, PaletteMode } from "./command-palette";
import { HotkeysHelp } from "./hotkeys-help";
import { getServerOrder, getServerPages, getServerTarget } from "./server-list";

const SEQUENCE_TIMEOUT_MS = 1200;

const SERVER_PAGE_ROUTES = {
  "server.game": routes.servers.game,
  "server.live": routes.servers.live,
  "server.players": routes.servers.players,
  "server.maps": routes.servers.maps,
  "server.tmx": routes.servers.tmx,
  "server.records": routes.servers.records,
  "server.settings": routes.servers.settings,
  "server.plugins": routes.servers.plugins,
  "server.files": routes.servers.files,
  "server.snapshots": routes.servers.snapshots,
} as const satisfies Partial<Record<HotkeyActionId, string>>;

const PANEL_ROUTES = {
  "nav.dashboard": routes.dashboard,
  "nav.dashboards": routes.dashboards.index,
  "nav.players": routes.players,
  "nav.plugins": routes.plugins.index,
  "nav.settings": routes.settings,
} as const satisfies Partial<Record<HotkeyActionId, string>>;

// Live actions on the current server; each asks for confirmation first
const SERVER_ACTIONS = {
  "server.nextMap": {
    run: (id: string) => nextMap(id),
    title: "Skip to the next map?",
    confirm: "Next map",
    success: "Skipped to the next map",
    failure: "Failed to skip the map",
  },
  "server.restartMap": {
    run: (id: string) => restartMap(id),
    title: "Restart the map?",
    confirm: "Restart",
    success: "Restarted the map",
    failure: "Failed to restart the map",
  },
  "server.pause": {
    run: (id: string) => pauseMatch(id, true),
    title: "Pause the match?",
    confirm: "Pause",
    success: "Match paused",
    failure: "Failed to pause the match",
  },
  "server.unpause": {
    run: (id: string) => pauseMatch(id, false),
    title: "Resume the match?",
    confirm: "Resume",
    success: "Match resumed",
    failure: "Failed to resume the match",
  },
} as const satisfies Partial<Record<HotkeyActionId, unknown>>;

type ServerActionId = keyof typeof SERVER_ACTIONS;

type PageHandlers = Partial<Record<HotkeyActionId, () => void>>;

interface HotkeysContextType {
  bindings: Record<HotkeyActionId, string | null>;
  enabled: boolean;
  // Page-specific actions; an action is only available while a handler is registered
  registerPageHandlers: (handlers: PageHandlers) => () => void;
  openPalette: (mode: PaletteMode) => void;
  openHelp: () => void;
}

const HotkeysContext = createContext<HotkeysContextType | null>(null);

export function useHotkeys() {
  const ctx = useContext(HotkeysContext);
  if (!ctx) throw new Error("useHotkeys must be used within HotkeysProvider");
  return ctx;
}

function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    return ![
      "checkbox",
      "radio",
      "button",
      "submit",
      "reset",
      "range",
      "color",
    ].includes(target.type);
  }
  return target.getAttribute("role") === "textbox";
}

// A dialog that isn't one of ours, so page shortcuts must not act behind it
function foreignDialogOpen() {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    ),
  ).some((el) => !el.hasAttribute("data-hotkeys-palette"));
}

function focusPageSearch() {
  const root =
    document.querySelector('[data-slot="sidebar-inset"]') ?? document;
  const candidates = root.querySelectorAll<HTMLInputElement>(
    '[data-page-search], input[type="search"], input[placeholder^="Search" i], input[placeholder^="Filter" i]',
  );
  const input = Array.from(candidates).find(
    (el) => !el.disabled && el.offsetParent !== null,
  );
  if (!input) return false;
  input.focus();
  input.select?.();
  return true;
}

export function HotkeysProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const { servers } = useServers();
  const { data: settings } = useHotkeySettings();
  const { toggleSidebar } = useSidebar();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  // Falls back to the server picked in the sidebar switcher on non-server pages
  const { selectedId: currentId } = useServerSwitcher();
  const currentServer = servers.find((s) => s.id === currentId);

  const [palette, setPalette] = useState<PaletteMode | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirm, setConfirm] = useState<ServerActionId | null>(null);
  const [pageHandlers, setPageHandlers] = useState<PageHandlers>({});

  const registerPageHandlers = useCallback((handlers: PageHandlers) => {
    setPageHandlers((prev) => ({ ...prev, ...handlers }));
    return () =>
      setPageHandlers((prev) => {
        const next = { ...prev };
        for (const id of Object.keys(handlers) as HotkeyActionId[]) {
          if (next[id] === handlers[id]) delete next[id];
        }
        return next;
      });
  }, []);

  const enabled = settings?.enabled ?? true;
  const bindings = useMemo(() => resolveBindings(settings), [settings]);

  const canRunServerActions =
    !!currentServer?.isConnected &&
    hasPermissionSync(
      session,
      routePermissions.servers.game.mapActions,
      currentServer.id,
    );

  const serverPageUrl = useCallback(
    (id: keyof typeof SERVER_PAGE_ROUTES) => {
      if (!currentServer) return null;
      const url = generatePath(SERVER_PAGE_ROUTES[id], {
        id: currentServer.id,
      });
      const page = getServerPages(currentServer, session).find(
        (p) => p.url === url,
      );
      return page && !page.disabled ? url : null;
    },
    [currentServer, session],
  );

  const adjacentServerUrl = useCallback(
    (step: 1 | -1) => {
      const order = getServerOrder(servers, session);
      if (order.length < 2) return null;
      const n = order.length;
      const index = order.findIndex((s) => s.id === currentId);
      // Without a current server, start from the first or last one
      const start = index !== -1 ? index : step === 1 ? -1 : 0;
      for (let i = 1; i <= n; i++) {
        const next = order[(((start + step * i) % n) + n) % n];
        const url = getServerTarget(next, session, pathname);
        if (url) return url;
      }
      return null;
    },
    [servers, session, currentId, pathname],
  );

  const isActionAvailable = useCallback(
    (id: HotkeyActionId): boolean => {
      if (id.startsWith("dashboard.")) return !!pageHandlers[id];
      if (id in SERVER_PAGE_ROUTES) {
        return !!serverPageUrl(id as keyof typeof SERVER_PAGE_ROUTES);
      }
      switch (id) {
        case "nav.plugins":
          return hasPermissionSync(session, routePermissions.plugins.view);
        case "server.prev":
        case "server.next":
          return servers.length > 1;
        case "server.nextMap":
        case "server.restartMap":
        case "server.pause":
        case "server.unpause":
          return canRunServerActions;
        default:
          return true;
      }
    },
    [serverPageUrl, session, servers.length, canRunServerActions, pageHandlers],
  );

  // Reads the live pause state so Shift+P can pause or resume
  const confirmPause = useCallback(
    async (serverId: string, resumeOnly: boolean) => {
      try {
        const state = await queryClient.fetchQuery({
          queryKey: queryKeys.pauseState(serverId),
          queryFn: ({ signal }) =>
            unwrap(getPauseState(serverId, signal), "GetPauseStateError"),
          staleTime: 0,
        });
        if (state.isPaused) setConfirm("server.unpause");
        else if (resumeOnly) toast.info("The match isn't paused");
        else if (state.pauseAvailable) setConfirm("server.pause");
        else toast.info("The current mode can't be paused");
      } catch (err) {
        toast.error("Failed to read the pause state", {
          description: getErrorMessage(err),
        });
      }
    },
    [queryClient],
  );

  const runAction = useCallback(
    (id: HotkeyActionId) => {
      if (id.startsWith("dashboard.")) {
        pageHandlers[id]?.();
        return;
      }
      if (id in SERVER_PAGE_ROUTES) {
        const url = serverPageUrl(id as keyof typeof SERVER_PAGE_ROUTES);
        if (url) router.push(url);
        else if (!currentServer) toast.info("Open a server first");
        return;
      }
      if (id in PANEL_ROUTES) {
        if (isActionAvailable(id))
          router.push(PANEL_ROUTES[id as keyof typeof PANEL_ROUTES]);
        return;
      }
      switch (id) {
        case "palette.servers":
          setPalette((p) => (p === "servers" ? null : "servers"));
          return;
        case "palette.commands":
          setPalette((p) => (p === "commands" ? null : "commands"));
          return;
        case "help":
          setHelpOpen((o) => !o);
          return;
        case "page.search":
          if (!focusPageSearch()) toast.info("This page has no search field");
          return;
        case "sidebar.toggle":
          toggleSidebar();
          return;
        case "server.prev":
        case "server.next": {
          const url = adjacentServerUrl(id === "server.next" ? 1 : -1);
          if (url) router.push(url);
          return;
        }
        case "server.pause":
          if (!currentServer) toast.info("Open a server first");
          else if (canRunServerActions) confirmPause(currentServer.id, false);
          return;
        case "server.unpause":
          if (!currentServer) toast.info("Open a server first");
          else if (canRunServerActions) confirmPause(currentServer.id, true);
          return;
        case "server.nextMap":
        case "server.restartMap":
          if (!currentServer) toast.info("Open a server first");
          else if (canRunServerActions) setConfirm(id);
          return;
      }
    },
    [
      serverPageUrl,
      currentServer,
      router,
      isActionAvailable,
      toggleSidebar,
      adjacentServerUrl,
      canRunServerActions,
      confirmPause,
      pageHandlers,
    ],
  );

  const runServerAction = async (id: ServerActionId) => {
    if (!currentServer) return;
    const action = SERVER_ACTIONS[id];
    try {
      const { error } = await action.run(currentServer.id);
      if (error) throw new Error(error);
      toast.success(action.success);
    } catch (err) {
      toast.error(action.failure, { description: getErrorMessage(err) });
    }
  };

  // Latest state for the window listener without re-binding it on every render
  const stateRef = useRef({ bindings, enabled, runAction, palette, helpOpen });
  stateRef.current = { bindings, enabled, runAction, palette, helpOpen };
  const sequence = useRef<{
    steps: KeyCombo[];
    timer?: ReturnType<typeof setTimeout>;
  }>({
    steps: [],
  });

  useEffect(() => {
    const reset = () => {
      clearTimeout(sequence.current.timer);
      sequence.current = { steps: [] };
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const { bindings, enabled, runAction, palette, helpOpen } =
        stateRef.current;
      if (
        !enabled ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat
      )
        return;
      const combo = comboFromEvent(event);
      if (!combo) return;

      const ownOverlay = palette !== null || helpOpen;
      if (!hasCommandModifier(combo) && isEditable(event.target))
        return reset();
      if (!ownOverlay && foreignDialogOpen()) return reset();

      let steps = [...sequence.current.steps, combo];
      let result = matchSequence(steps, bindings);
      if (result.type === "none" && steps.length > 1) {
        steps = [combo];
        result = matchSequence(steps, bindings);
      }

      if (result.type === "pending") {
        event.preventDefault();
        clearTimeout(sequence.current.timer);
        sequence.current = {
          steps,
          timer: setTimeout(reset, SEQUENCE_TIMEOUT_MS),
        };
        return;
      }
      reset();
      if (result.type !== "match") return;
      // Inside our own overlays only the toggles for those overlays work
      if (
        ownOverlay &&
        !["palette.servers", "palette.commands", "help"].includes(result.id)
      ) {
        return;
      }
      event.preventDefault();
      runAction(result.id);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      reset();
    };
  }, []);

  const value = useMemo(
    () => ({
      bindings,
      enabled,
      registerPageHandlers,
      openPalette: (mode: PaletteMode) => setPalette(mode),
      openHelp: () => setHelpOpen(true),
    }),
    [bindings, enabled, registerPageHandlers],
  );

  return (
    <HotkeysContext.Provider value={value}>
      {children}
      <CommandPalette
        open={palette !== null}
        mode={palette ?? "servers"}
        onOpenChange={(open) => !open && setPalette(null)}
        bindings={bindings}
        isActionAvailable={isActionAvailable}
        onRunAction={runAction}
        onNavigate={(url) => router.push(url)}
      />
      <HotkeysHelp
        open={helpOpen}
        onOpenChange={setHelpOpen}
        bindings={bindings}
        enabled={enabled}
      />
      <ConfirmModal
        isOpen={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const action = confirm;
          setConfirm(null);
          if (action) runServerAction(action);
        }}
        title={confirm ? SERVER_ACTIONS[confirm].title : ""}
        description={`This affects everyone playing on ${currentServer?.name ?? "the server"}.`}
        confirmText={confirm ? SERVER_ACTIONS[confirm].confirm : ""}
        cancelText="Cancel"
        variant="default"
      />
    </HotkeysContext.Provider>
  );
}

// Registers page-specific hotkey handlers while the calling component is mounted.
// Pass undefined for an action the page can't run right now, so it drops out of the palette.
export function usePageHotkeys(
  handlers: Partial<Record<HotkeyActionId, (() => void) | undefined>>,
) {
  const { registerPageHandlers } = useHotkeys();
  const latest = useRef(handlers);
  latest.current = handlers;
  const ids = (Object.keys(handlers) as HotkeyActionId[])
    .filter((id) => handlers[id])
    .sort()
    .join(",");

  useEffect(() => {
    if (!ids) return;
    const stable: PageHandlers = {};
    for (const id of ids.split(",") as HotkeyActionId[]) {
      stable[id] = () => latest.current[id]?.();
    }
    return registerPageHandlers(stable);
  }, [ids, registerPageHandlers]);
}
