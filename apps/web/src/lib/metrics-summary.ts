import type {
  MetricFamily,
  MetricLabels,
  MetricSample,
  MetricsOverview,
} from "@tmcontrolpanel/shared";

// Condenses raw GBX metric snapshots into what the admin metrics page shows.
// Counters are totals since each process started.

export interface MetricsProcessRow {
  node: string;
  // "main" (single process), "front" or the worker slot
  worker: string;
  // Front's view of whether the worker answered the last scrape; null for main/front
  up: boolean | null;
  startedAt: number | null;
  memoryBytes: number | null;
  heapBytes: number | null;
  cpuSeconds: number | null;
  eventLoopP99Ms: number | null;
  serversManaged: number | null;
  serversConnected: number | null;
  leasesOwned: number | null;
  wsConnections: number | null;
}

export interface MetricsPluginRow {
  plugin: string;
  errors: number;
  timeouts: number;
  faults: number;
  executions: number;
  avgMs: number | null;
  p95Ms: number | null;
}

export interface MetricsRouteRow {
  method: string;
  route: string;
  requests: number;
  serverErrors: number;
  avgMs: number | null;
  p95Ms: number | null;
}

export interface MetricsSummary {
  nodes: { nodeId: string; collectedAt: number }[];
  totals: {
    serversManaged: number;
    serversConnected: number;
    connects: number;
    disconnects: number;
    connectionErrors: number;
    reconnectAttempts: number;
    leasesOwned: number;
    leasesAcquired: number;
    leasesLost: Record<string, number>;
    workersLive: number;
    workersDown: number;
    httpRequests: number;
    httpServerErrors: number;
    wsConnections: number;
    wsMessagesSent: number;
  };
  // Null when no node has the event archive turned on
  archive: {
    spoolBytes: number;
    events: number;
    droppedEvents: number;
    uploadedBytes: number;
  } | null;
  processes: MetricsProcessRow[];
  plugins: MetricsPluginRow[];
  routes: MetricsRouteRow[];
}

type Indexed = Map<string, MetricFamily>;

const samplesOf = (families: Indexed, name: string): MetricSample[] =>
  families.get(name)?.samples ?? [];

const sum = (samples: MetricSample[], filter?: (l: MetricLabels) => boolean) =>
  samples.reduce(
    (total, s) => (!filter || filter(s.labels) ? total + s.value : total),
    0,
  );

const processKey = (labels: MetricLabels) =>
  `${labels.node ?? ""}\u0000${labels.worker ?? ""}`;

interface HistogramSeries {
  labels: MetricLabels;
  buckets: { le: number; count: number }[];
  sum: number;
  count: number;
}

// Groups histogram samples by their labels without "le"
function histogramSeries(
  family: MetricFamily | undefined,
  groupBy: (labels: MetricLabels) => string,
): Map<string, HistogramSeries> {
  const series = new Map<string, HistogramSeries>();
  for (const sample of family?.samples ?? []) {
    const { le, ...labels } = sample.labels;
    const key = groupBy(labels);
    let entry = series.get(key);
    if (!entry) {
      entry = { labels, buckets: [], sum: 0, count: 0 };
      series.set(key, entry);
    }
    if (sample.suffix === "_bucket" && le !== undefined) {
      const bound = le === "+Inf" ? Infinity : Number(le);
      const bucket = entry.buckets.find((b) => b.le === bound);
      if (bucket) bucket.count += sample.value;
      else entry.buckets.push({ le: bound, count: sample.value });
    } else if (sample.suffix === "_sum") entry.sum += sample.value;
    else if (sample.suffix === "_count") entry.count += sample.value;
  }
  for (const entry of series.values())
    entry.buckets.sort((a, b) => a.le - b.le);
  return series;
}

// Upper bound of the bucket holding the quantile, like a coarse histogram_quantile
export function bucketQuantile(
  buckets: { le: number; count: number }[],
  quantile: number,
): number | null {
  const total = buckets.at(-1)?.count ?? 0;
  if (total === 0) return null;
  const rank = quantile * total;
  for (const bucket of buckets) {
    if (bucket.count >= rank)
      return Number.isFinite(bucket.le)
        ? bucket.le
        : (buckets.at(-2)?.le ?? null);
  }
  return null;
}

const ms = (seconds: number | null) =>
  seconds === null ? null : seconds * 1000;

export function summarizeMetrics(overview: MetricsOverview): MetricsSummary {
  const families: Indexed = new Map();
  for (const node of overview.nodes) {
    for (const family of node.families) {
      const existing = families.get(family.name);
      if (!existing)
        families.set(family.name, { ...family, samples: [...family.samples] });
      else if (existing.type === family.type)
        existing.samples.push(...family.samples);
    }
  }
  const get = (name: string) => samplesOf(families, name);

  // One row per process that reported anything, plus workers the front saw as down
  const rows = new Map<string, MetricsProcessRow>();
  const row = (labels: MetricLabels) => {
    const key = processKey(labels);
    let entry = rows.get(key);
    if (!entry) {
      entry = {
        node: labels.node ?? "",
        worker: labels.worker ?? "",
        up: null,
        startedAt: null,
        memoryBytes: null,
        heapBytes: null,
        cpuSeconds: null,
        eventLoopP99Ms: null,
        serversManaged: null,
        serversConnected: null,
        leasesOwned: null,
        wsConnections: null,
      };
      rows.set(key, entry);
    }
    return entry;
  };
  const fill = (name: string, field: keyof MetricsProcessRow, scale = 1) => {
    for (const sample of get(name)) {
      const target = row(sample.labels) as unknown as Record<string, unknown>;
      target[field] =
        ((target[field] as number | null) ?? 0) + sample.value * scale;
    }
  };
  fill("process_start_time_seconds", "startedAt", 1000);
  fill("process_resident_memory_bytes", "memoryBytes");
  fill("nodejs_heap_used_bytes", "heapBytes");
  fill("process_cpu_seconds_total", "cpuSeconds");
  fill("tmcp_gbx_servers_managed", "serversManaged");
  fill("tmcp_gbx_servers_connected", "serversConnected");
  fill("tmcp_cluster_leases_owned", "leasesOwned");
  fill("tmcp_ws_connections", "wsConnections");
  for (const sample of get("nodejs_eventloop_delay_seconds"))
    if (sample.labels.quantile === "0.99")
      row(sample.labels).eventLoopP99Ms = sample.value * 1000;
  for (const sample of get("tmcp_metrics_worker_up"))
    row(sample.labels).up = sample.value === 1;

  const processes = [...rows.values()].sort(
    (a, b) =>
      a.node.localeCompare(b.node) ||
      a.worker.localeCompare(b.worker, undefined, { numeric: true }),
  );

  const leasesLost: Record<string, number> = {};
  for (const sample of get("tmcp_cluster_lease_lost_total")) {
    const reason = sample.labels.reason ?? "unknown";
    leasesLost[reason] = (leasesLost[reason] ?? 0) + sample.value;
  }

  // Plugins: error counters by kind, execution time histogram
  const plugins = new Map<string, MetricsPluginRow>();
  const plugin = (name: string) => {
    let entry = plugins.get(name);
    if (!entry) {
      entry = {
        plugin: name,
        errors: 0,
        timeouts: 0,
        faults: 0,
        executions: 0,
        avgMs: null,
        p95Ms: null,
      };
      plugins.set(name, entry);
    }
    return entry;
  };
  for (const sample of get("tmcp_plugin_errors_total")) {
    const entry = plugin(sample.labels.plugin ?? "unknown");
    if (sample.labels.kind === "timeout") entry.timeouts += sample.value;
    else if (sample.labels.kind === "fault") entry.faults += sample.value;
    else entry.errors += sample.value;
  }
  for (const series of histogramSeries(
    families.get("tmcp_plugin_sandbox_duration_seconds"),
    (labels) => labels.plugin ?? "unknown",
  ).values()) {
    const entry = plugin(series.labels.plugin ?? "unknown");
    entry.executions = series.count;
    entry.avgMs = series.count ? (series.sum / series.count) * 1000 : null;
    entry.p95Ms = ms(bucketQuantile(series.buckets, 0.95));
  }

  // HTTP routes across every front
  const httpRequests = get("tmcp_http_requests_total");
  const is5xx = (labels: MetricLabels) => (labels.status ?? "").startsWith("5");
  const routes: MetricsRouteRow[] = [
    ...histogramSeries(
      families.get("tmcp_http_request_duration_seconds"),
      (labels) => `${labels.method} ${labels.route}`,
    ).values(),
  ].map((series) => {
    const { method = "", route = "" } = series.labels;
    const match = (labels: MetricLabels) =>
      labels.method === method && labels.route === route;
    return {
      method,
      route,
      requests: sum(httpRequests, match),
      serverErrors: sum(httpRequests, (l) => match(l) && is5xx(l)),
      avgMs: series.count ? (series.sum / series.count) * 1000 : null,
      p95Ms: ms(bucketQuantile(series.buckets, 0.95)),
    };
  });
  routes.sort((a, b) => b.requests - a.requests);

  // The spool directory is shared per node, so take each node's largest reading
  const spoolByNode = new Map<string, number>();
  for (const sample of get("tmcp_event_archive_spool_bytes")) {
    const node = sample.labels.node ?? "";
    spoolByNode.set(node, Math.max(spoolByNode.get(node) ?? 0, sample.value));
  }
  const archive = families.has("tmcp_event_archive_events_total")
    ? {
        spoolBytes: [...spoolByNode.values()].reduce((a, b) => a + b, 0),
        events: sum(get("tmcp_event_archive_events_total")),
        droppedEvents: sum(get("tmcp_event_archive_dropped_events_total")),
        uploadedBytes: sum(get("tmcp_event_archive_uploaded_bytes_total")),
      }
    : null;

  return {
    nodes: overview.nodes.map(({ nodeId, collectedAt }) => ({
      nodeId,
      collectedAt,
    })),
    totals: {
      serversManaged: sum(get("tmcp_gbx_servers_managed")),
      serversConnected: sum(get("tmcp_gbx_servers_connected")),
      connects: sum(get("tmcp_gbx_connects_total")),
      disconnects: sum(get("tmcp_gbx_disconnects_total")),
      connectionErrors: sum(get("tmcp_gbx_connection_errors_total")),
      reconnectAttempts: sum(get("tmcp_gbx_reconnect_attempts_total")),
      leasesOwned: sum(get("tmcp_cluster_leases_owned")),
      leasesAcquired: sum(get("tmcp_cluster_lease_acquired_total")),
      leasesLost,
      workersLive: sum(get("tmcp_cluster_workers_live")),
      workersDown: get("tmcp_metrics_worker_up").filter((s) => s.value !== 1)
        .length,
      httpRequests: sum(httpRequests),
      httpServerErrors: sum(httpRequests, is5xx),
      wsConnections: sum(get("tmcp_ws_connections")),
      wsMessagesSent: sum(get("tmcp_ws_messages_sent_total")),
    },
    archive,
    processes,
    plugins: [...plugins.values()].sort(
      (a, b) =>
        b.errors + b.timeouts + b.faults - (a.errors + a.timeouts + a.faults) ||
        a.plugin.localeCompare(b.plugin),
    ),
    routes,
  };
}
