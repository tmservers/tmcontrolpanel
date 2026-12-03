// One shared map-channel socket per server, however many components listen. Kept free of React for tests.

export type MapChannelListener = (type: string, data: any) => void;

// Opens the socket for a server and returns a function that closes it
export type MapChannelOpener = (
  serverId: string,
  onMessage: MapChannelListener,
) => () => void;

interface Channel {
  listeners: Set<MapChannelListener>;
  close: () => void;
  // The channel only sends the active map on open, so late listeners get this copy instead
  activeMap?: { uid: string | undefined };
}

export function createMapChannels(open: MapChannelOpener) {
  const channels = new Map<string, Channel>();

  return function subscribe(
    serverId: string,
    listener: MapChannelListener,
  ): () => void {
    let channel = channels.get(serverId);
    if (!channel) {
      const created: Channel = { listeners: new Set(), close: () => {} };
      created.close = open(serverId, (type, data) => {
        if (type === "activeMap") created.activeMap = { uid: data };
        else if (type === "startMap") created.activeMap = { uid: data?.mapUid };
        for (const l of created.listeners) l(type, data);
      });
      channels.set(serverId, created);
      channel = created;
    } else if (channel.activeMap) {
      listener("activeMap", channel.activeMap.uid);
    }

    const current = channel;
    current.listeners.add(listener);
    return () => {
      current.listeners.delete(listener);
      if (current.listeners.size > 0) return;
      current.close();
      channels.delete(serverId);
    };
  };
}
