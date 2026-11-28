import { describe, expect, it, vi } from "vitest";
import { ActiveConnection } from "../../src/core/gbx/active-connection";
import type { GbxSession } from "../../src/core/gbx/connection";

function session(call: GbxSession["call"]): GbxSession {
  return {
    call,
    callScript: vi.fn(async () => undefined) as GbxSession["callScript"],
    multicall: vi.fn(async () => []),
    send: vi.fn(),
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    onCallback: vi.fn(),
    onDisconnect: vi.fn(),
  };
}

describe("ActiveConnection call observer", () => {
  it("observes successful calls, skips rejected calls, and isolates observer errors", async () => {
    const observe = vi.fn();
    const connection = new ActiveConnection(
      () =>
        session(
          vi.fn(async (method: string) => {
            if (method === "bad") throw Error("failed");
            return 7;
          }) as GbxSession["call"],
        ),
      observe,
    );
    await expect(connection.call("good", "param")).resolves.toBe(7);
    await expect(connection.call("bad")).rejects.toThrow("failed");
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledWith("good", ["param"]);
    const safe = new ActiveConnection(
      () => session(vi.fn(async () => 3) as GbxSession["call"]),
      () => {
        throw Error("observer");
      },
    );
    await expect(safe.call("okay")).resolves.toBe(3);
  });
});
