import { bucketQuantile, summarizeMetrics } from "@/lib/metrics-summary";
import type {
  MetricFamily,
  MetricLabels,
  MetricType,
  NodeMetrics,
} from "@tmcontrolpanel/shared";
import { describe, expect, it } from "vitest";

type Row = [MetricLabels, number, string?];

const family = (name: string, type: MetricType, rows: Row[]): MetricFamily => ({
  name,
  help: name,
  type,
  samples: rows.map(([labels, value, suffix]) => ({ labels, value, suffix })),
});

const histogram = (
  name: string,
  labels: MetricLabels,
  buckets: [string, number][],
  sum: number,
) =>
  family(name, "histogram", [
    ...buckets.map(([le, n]): Row => [{ ...labels, le }, n, "_bucket"]),
    [labels, sum, "_sum"],
    [labels, buckets.at(-1)![1], "_count"],
  ]);

const front = { node: "a", worker: "front" };
const one = { node: "a", worker: "1" };
const ten = { node: "a", worker: "10" };
const main = { node: "b", worker: "main" };
const route = { method: "GET", route: "/internal/servers" };
const health = { method: "GET", route: "/health" };

const nodeA: NodeMetrics = {
  nodeId: "a",
  collectedAt: 1000,
  families: [
    family("process_start_time_seconds", "gauge", [[one, 100]]),
    family("process_resident_memory_bytes", "gauge", [
      [ten, 30],
      [one, 20],
      [front, 10],
    ]),
    family("nodejs_eventloop_delay_seconds", "gauge", [
      [{ ...one, quantile: "0.5" }, 0.001],
      [{ ...one, quantile: "0.99" }, 0.025],
      [{ ...one, quantile: "1" }, 0.5],
    ]),
    family("tmcp_gbx_servers_managed", "gauge", [
      [one, 3],
      [ten, 1],
    ]),
    family("tmcp_gbx_servers_connected", "gauge", [[one, 2]]),
    family("tmcp_cluster_workers_live", "gauge", [[front, 2]]),
    family("tmcp_metrics_worker_up", "gauge", [
      [one, 1],
      [{ node: "a", worker: "2" }, 0],
    ]),
    family("tmcp_cluster_lease_lost_total", "counter", [
      [{ ...one, reason: "lost" }, 1],
      [{ ...ten, reason: "lost" }, 2],
      [{ ...one, reason: "shutdown" }, 4],
    ]),
    family("tmcp_plugin_errors_total", "counter", [
      [{ ...one, plugin: "quiet", kind: "error" }, 1],
      [{ ...one, plugin: "noisy", kind: "error" }, 2],
      [{ ...one, plugin: "noisy", kind: "timeout" }, 3],
      [{ ...ten, plugin: "noisy", kind: "fault" }, 4],
    ]),
    histogram(
      "tmcp_plugin_sandbox_duration_seconds",
      { ...one, plugin: "noisy" },
      [
        ["0.01", 8],
        ["0.1", 10],
        ["+Inf", 10],
      ],
      0.2,
    ),
    family("tmcp_http_requests_total", "counter", [
      [{ ...front, ...route, status: "200" }, 8],
      [{ ...front, ...route, status: "500" }, 2],
      [{ ...front, ...health, status: "200" }, 1],
    ]),
    {
      ...histogram(
        "tmcp_http_request_duration_seconds",
        { ...front, ...health },
        [
          ["0.1", 1],
          ["+Inf", 1],
        ],
        0.05,
      ),
    },
    family("tmcp_event_archive_spool_bytes", "gauge", [
      [one, 500],
      [ten, 500],
    ]),
    family("tmcp_event_archive_events_total", "counter", [
      [one, 5],
      [ten, 6],
    ]),
    family("tmcp_event_archive_dropped_events_total", "counter", [[one, 1]]),
    family("tmcp_event_archive_uploaded_bytes_total", "counter", [[ten, 99]]),
  ],
};
// The route histogram of the busier route comes from the same node
nodeA.families
  .find((f) => f.name === "tmcp_http_request_duration_seconds")!
  .samples.push(
    ...histogram(
      "tmcp_http_request_duration_seconds",
      { ...front, ...route },
      [
        ["0.1", 10],
        ["+Inf", 10],
      ],
      0.5,
    ).samples,
  );

const nodeB: NodeMetrics = {
  nodeId: "b",
  collectedAt: 2000,
  families: [
    family("process_resident_memory_bytes", "gauge", [[main, 40]]),
    family("tmcp_gbx_servers_managed", "gauge", [[main, 2]]),
    family("tmcp_gbx_servers_connected", "gauge", [[main, 2]]),
    family("tmcp_event_archive_spool_bytes", "gauge", [[main, 500]]),
    family("tmcp_event_archive_events_total", "counter", [[main, 1]]),
  ],
};

describe("summarizeMetrics", () => {
  const summary = summarizeMetrics({ nodes: [nodeA, nodeB] });

  it("totals counters and gauges across nodes", () => {
    expect(summary.nodes).toEqual([
      { nodeId: "a", collectedAt: 1000 },
      { nodeId: "b", collectedAt: 2000 },
    ]);
    expect(summary.totals).toMatchObject({
      serversManaged: 6,
      serversConnected: 4,
      workersLive: 2,
      workersDown: 1,
      httpRequests: 11,
      httpServerErrors: 2,
      connectionErrors: 0,
      leasesLost: { lost: 3, shutdown: 4 },
    });
  });

  it("builds one sorted row per process, including down workers", () => {
    expect(summary.processes.map((p) => [p.node, p.worker, p.up])).toEqual([
      ["a", "1", true],
      ["a", "2", false],
      ["a", "10", null],
      ["a", "front", null],
      ["b", "main", null],
    ]);
    expect(summary.processes[0]).toMatchObject({
      startedAt: 100_000,
      memoryBytes: 20,
      eventLoopP99Ms: 25,
      serversManaged: 3,
      serversConnected: 2,
      heapBytes: null,
    });
  });

  it("splits plugin errors by kind and sorts the noisiest first", () => {
    expect(summary.plugins).toEqual([
      {
        plugin: "noisy",
        errors: 2,
        timeouts: 3,
        faults: 4,
        executions: 10,
        avgMs: expect.closeTo(20),
        p95Ms: 100,
      },
      {
        plugin: "quiet",
        errors: 1,
        timeouts: 0,
        faults: 0,
        executions: 0,
        avgMs: null,
        p95Ms: null,
      },
    ]);
  });

  it("lists routes by request count", () => {
    expect(summary.routes).toEqual([
      {
        ...route,
        requests: 10,
        serverErrors: 2,
        avgMs: expect.closeTo(50),
        p95Ms: 100,
      },
      {
        ...health,
        requests: 1,
        serverErrors: 0,
        avgMs: expect.closeTo(50),
        p95Ms: 100,
      },
    ]);
  });

  it("counts the shared spool once per node", () => {
    expect(summary.archive).toEqual({
      spoolBytes: 1000,
      events: 12,
      droppedEvents: 1,
      uploadedBytes: 99,
    });
  });

  it("has no archive when no node reports it", () => {
    expect(summarizeMetrics({ nodes: [] }).archive).toBeNull();
  });
});

describe("bucketQuantile", () => {
  it("returns null without observations", () => {
    expect(bucketQuantile([], 0.95)).toBeNull();
    expect(bucketQuantile([{ le: Infinity, count: 0 }], 0.95)).toBeNull();
  });

  it("returns the upper bound of the bucket holding the quantile", () => {
    const buckets = [
      { le: 1, count: 5 },
      { le: 2, count: 10 },
      { le: Infinity, count: 10 },
    ];
    expect(bucketQuantile(buckets, 0.5)).toBe(1);
    expect(bucketQuantile(buckets, 0.95)).toBe(2);
  });

  it("falls back to the last finite bound in the +Inf bucket", () => {
    expect(
      bucketQuantile(
        [
          { le: 1, count: 0 },
          { le: Infinity, count: 3 },
        ],
        0.95,
      ),
    ).toBe(1);
    expect(bucketQuantile([{ le: Infinity, count: 3 }], 0.95)).toBeNull();
  });
});
