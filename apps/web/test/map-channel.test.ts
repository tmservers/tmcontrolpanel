import { createMapChannels, type MapChannelListener } from "@/lib/map-channel";
import { describe, expect, it, vi } from "vitest";

function setup() {
  const sockets: {
    serverId: string;
    emit: MapChannelListener;
    close: ReturnType<typeof vi.fn>;
  }[] = [];
  const subscribe = createMapChannels((serverId, onMessage) => {
    const close = vi.fn();
    sockets.push({ serverId, emit: onMessage, close });
    return close;
  });
  return { subscribe, sockets };
}

describe("shared map channel", () => {
  it("opens one socket per server and fans messages out to every listener", () => {
    const { subscribe, sockets } = setup();
    const a = vi.fn();
    const b = vi.fn();
    subscribe("s1", a);
    subscribe("s1", b);
    subscribe("s2", vi.fn());

    expect(sockets.map((s) => s.serverId)).toEqual(["s1", "s2"]);
    sockets[0].emit("startMap", { mapUid: "m2" });
    expect(a).toHaveBeenCalledWith("startMap", { mapUid: "m2" });
    expect(b).toHaveBeenCalledWith("startMap", { mapUid: "m2" });
  });

  it("replays the latest active map to listeners that join later", () => {
    const { subscribe, sockets } = setup();
    subscribe("s1", vi.fn());

    const early = vi.fn();
    sockets[0].emit("activeMap", "m1");
    subscribe("s1", early);
    expect(early).toHaveBeenCalledWith("activeMap", "m1");

    const late = vi.fn();
    sockets[0].emit("startMap", { mapUid: "m2" });
    subscribe("s1", late);
    expect(late).toHaveBeenCalledWith("activeMap", "m2");
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("closes the socket after the last listener leaves and reopens on demand", () => {
    const { subscribe, sockets } = setup();
    const offA = subscribe("s1", vi.fn());
    const offB = subscribe("s1", vi.fn());

    offA();
    expect(sockets[0].close).not.toHaveBeenCalled();
    offB();
    expect(sockets[0].close).toHaveBeenCalledTimes(1);

    const again = vi.fn();
    subscribe("s1", again);
    expect(sockets).toHaveLength(2);
    // A fresh socket resyncs itself, so nothing stale is replayed
    expect(again).not.toHaveBeenCalled();
  });
});
