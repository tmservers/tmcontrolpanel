import type { ClusterWorker, NodeMetrics } from "@tmcontrolpanel/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerGateway } from "../../src/core/cluster/gateway";
import { NodeMetricsPublisher } from "../../src/core/cluster/node-metrics";
import {
  clusterKeys,
  type ClusterStore,
} from "../../src/core/cluster/protocol";
import { FakeClock } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";

const families = [
  { name: "up", help: "up", type: "gauge" as const, samples: [] },
];
const snapshot = (nodeId: string): NodeMetrics => ({
  nodeId,
  collectedAt: 5,
  families: [],
});

const worker = (nodeId: string, slot: number): ClusterWorker => ({
  id: `${nodeId}:${slot}`,
  nodeId,
  pid: null,
  startedAt: null,
  servers: [],
});

function setup(
  options: { shared?: boolean; values?: Record<string, string> } = {},
) {
  const values = new Map(Object.entries(options.values ?? {}));
  const store = {
    setFlag: vi.fn(async (key: string, value: string, _ttlMs?: number) => {
      values.set(key, value);
    }),
    deleteFlag: vi.fn(async (key: string) => {
      values.delete(key);
    }),
    owners: vi.fn(async (keys: string[]) =>
      keys.map((key) => values.get(key) ?? null),
    ),
  };
  const gateway = {
    overview: vi.fn(async () => ({
      mode: "cluster" as const,
      workers: [worker("c", 1), worker("a", 1), worker("b", 1), worker("b", 2)],
      servers: [],
    })),
  };
  const clock = new FakeClock();
  const publisher = new NodeMetricsPublisher({
    nodeId: "a",
    collect: async () => families,
    gateway: gateway as unknown as ServerGateway,
    clock,
    log: silentLogger,
    store:
      options.shared === false ? undefined : (store as unknown as ClusterStore),
    intervalMs: 1000,
  });
  return { publisher, store, gateway, clock, values };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("NodeMetricsPublisher", () => {
  it("reports only its own node without a store", async () => {
    const { publisher, gateway, clock, store } = setup({ shared: false });
    publisher.start();
    expect(await publisher.overview()).toEqual({
      nodes: [{ nodeId: "a", collectedAt: clock.now(), families }],
    });
    expect(gateway.overview).not.toHaveBeenCalled();
    expect(store.setFlag).not.toHaveBeenCalled();
    await publisher.stop();
  });

  it("combines its fresh snapshot with the peers' shared ones", async () => {
    const { publisher, store, clock } = setup({
      values: {
        [clusterKeys.metrics("a")]: JSON.stringify(snapshot("a")),
        [clusterKeys.metrics("b")]: JSON.stringify(snapshot("b")),
        [clusterKeys.metrics("c")]: JSON.stringify(snapshot("c")),
      },
    });
    expect(await publisher.overview()).toEqual({
      nodes: [
        { nodeId: "a", collectedAt: clock.now(), families },
        snapshot("b"),
        snapshot("c"),
      ],
    });
    expect(store.owners).toHaveBeenCalledWith([
      clusterKeys.metrics("b"),
      clusterKeys.metrics("c"),
    ]);
  });

  it("skips peers with a missing or invalid snapshot", async () => {
    const { publisher } = setup({
      values: { [clusterKeys.metrics("c")]: "{not json" },
    });
    const { nodes } = await publisher.overview();
    expect(nodes.map((node) => node.nodeId)).toEqual(["a"]);
  });

  it("shares snapshots on an interval and removes them on stop", async () => {
    vi.useFakeTimers();
    const { publisher, store, clock, values } = setup();
    const key = clusterKeys.metrics("a");

    publisher.start();
    publisher.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.setFlag).toHaveBeenCalledTimes(1);
    expect(store.setFlag).toHaveBeenCalledWith(
      key,
      JSON.stringify({ nodeId: "a", collectedAt: clock.now(), families }),
      3000,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.setFlag).toHaveBeenCalledTimes(2);

    await publisher.stop();
    expect(store.deleteFlag).toHaveBeenCalledWith(key);
    expect(values.has(key)).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.setFlag).toHaveBeenCalledTimes(2);
  });
});
