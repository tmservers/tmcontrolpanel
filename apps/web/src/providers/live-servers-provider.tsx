"use client";

import useWebSocket from "@/hooks/use-websocket";
import {
  type LiveServerState,
  applyLiveMessage,
  initialLiveServerState,
} from "@/lib/live-state";
import { wsPaths } from "@tmcontrolpanel/shared";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";

// Per-server state store, so each widget re-renders only for its own server
class LiveServerStore {
  private state = initialLiveServerState();
  private listeners = new Set<() => void>();

  get = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  apply(type: string, data: unknown) {
    const next = applyLiveMessage(this.state, type, data);
    if (next === this.state) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }
}

const LiveServersContext = createContext<Map<string, LiveServerStore> | null>(
  null,
);

// Opens one live socket per distinct server, shared by every widget of that server
export function LiveServersProvider({
  serverIds,
  children,
}: {
  serverIds: string[];
  children: React.ReactNode;
}) {
  const storesRef = useRef(new Map<string, LiveServerStore>());
  const unique = useMemo(
    () => [...new Set(serverIds)].sort(),
    [serverIds.join(",")],
  );

  const stores = storesRef.current;
  for (const id of unique) {
    if (!stores.has(id)) stores.set(id, new LiveServerStore());
  }
  for (const id of stores.keys()) {
    if (!unique.includes(id)) stores.delete(id);
  }

  return (
    <LiveServersContext.Provider value={stores}>
      {unique.map((id) => (
        <LiveServerConnection key={id} serverId={id} store={stores.get(id)!} />
      ))}
      {children}
    </LiveServersContext.Provider>
  );
}

function LiveServerConnection({
  serverId,
  store,
}: {
  serverId: string;
  store: LiveServerStore;
}) {
  const onMessage = useCallback(
    (type: string, data: unknown) => store.apply(type, data),
    [store],
  );
  // The key on this component reopens the socket if the store is replaced
  useWebSocket({ path: wsPaths.live(serverId), onMessage });
  return null;
}

const emptyState = initialLiveServerState();
const noopSubscribe = () => () => {};

export function useLiveServer(serverId: string): LiveServerState {
  const stores = useContext(LiveServersContext);
  if (!stores) {
    throw new Error("useLiveServer must be used inside LiveServersProvider");
  }
  const store = stores.get(serverId);
  return useSyncExternalStore(
    store?.subscribe ?? noopSubscribe,
    store?.get ?? (() => emptyState),
    store?.get ?? (() => emptyState),
  );
}
