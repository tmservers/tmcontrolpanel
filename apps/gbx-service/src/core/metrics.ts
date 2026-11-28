import { monitorEventLoopDelay } from "node:perf_hooks";

// Dependency-free Prometheus metrics. Every process keeps its own registry; the front
// merges worker snapshots (sent over IPC) into one exposition, labelled per node and worker.

export type Labels = Record<string, string>;
export type MetricType = "counter" | "gauge" | "histogram";

export interface Sample {
  // Appended to the family name, e.g. "_bucket" for histograms
  suffix?: string;
  labels: Labels;
  value: number;
}

export interface MetricFamily {
  name: string;
  help: string;
  type: MetricType;
  samples: Sample[];
}

const labelKey = (labels: Labels) =>
  JSON.stringify(Object.entries(labels).sort(([a], [b]) => (a < b ? -1 : 1)));

abstract class Metric {
  constructor(
    readonly name: string,
    readonly help: string,
    readonly type: MetricType,
  ) {}
  abstract samples(): Sample[];
}

export class Counter extends Metric {
  private readonly values = new Map<
    string,
    { labels: Labels; value: number }
  >();

  constructor(name: string, help: string) {
    super(name, help, "counter");
  }

  inc(labels: Labels = {}, by = 1): void {
    const key = labelKey(labels);
    const entry = this.values.get(key);
    if (entry) entry.value += by;
    else this.values.set(key, { labels, value: by });
  }

  samples(): Sample[] {
    return [...this.values.values()].map(({ labels, value }) => ({
      labels,
      value,
    }));
  }
}

export type GaugeCollect = () => number | Array<[Labels, number]>;

export class Gauge extends Metric {
  private readonly values = new Map<
    string,
    { labels: Labels; value: number }
  >();
  collect: GaugeCollect | null = null;

  // type "counter" for totals read from elsewhere on scrape (CPU time, archive stats)
  constructor(name: string, help: string, type: "gauge" | "counter" = "gauge") {
    super(name, help, type);
  }

  set(value: number, labels: Labels = {}): void {
    this.values.set(labelKey(labels), { labels, value });
  }

  inc(labels: Labels = {}, by = 1): void {
    const key = labelKey(labels);
    const entry = this.values.get(key);
    if (entry) entry.value += by;
    else this.values.set(key, { labels, value: by });
  }

  dec(labels: Labels = {}, by = 1): void {
    this.inc(labels, -by);
  }

  samples(): Sample[] {
    if (this.collect) {
      const result = this.collect();
      return typeof result === "number"
        ? [{ labels: {}, value: result }]
        : result.map(([labels, value]) => ({ labels, value }));
    }
    return [...this.values.values()].map(({ labels, value }) => ({
      labels,
      value,
    }));
  }
}

export const DEFAULT_BUCKETS = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
];

interface HistogramSeries {
  labels: Labels;
  counts: number[];
  sum: number;
  count: number;
}

export class Histogram extends Metric {
  private readonly series = new Map<string, HistogramSeries>();

  constructor(
    name: string,
    help: string,
    readonly buckets: number[] = DEFAULT_BUCKETS,
  ) {
    super(name, help, "histogram");
  }

  observe(value: number, labels: Labels = {}): void {
    const key = labelKey(labels);
    let entry = this.series.get(key);
    if (!entry) {
      entry = {
        labels,
        counts: this.buckets.map(() => 0),
        sum: 0,
        count: 0,
      };
      this.series.set(key, entry);
    }
    // Cumulative buckets, as the exposition format expects
    for (let i = 0; i < this.buckets.length; i++)
      if (value <= this.buckets[i]) entry.counts[i]++;
    entry.sum += value;
    entry.count++;
  }

  // Returns a function that records the elapsed seconds when called
  startTimer(labels: Labels = {}): (extra?: Labels) => void {
    const start = performance.now();
    return (extra) =>
      this.observe((performance.now() - start) / 1000, { ...labels, ...extra });
  }

  samples(): Sample[] {
    const out: Sample[] = [];
    for (const { labels, counts, sum, count } of this.series.values()) {
      this.buckets.forEach((le, i) =>
        out.push({
          suffix: "_bucket",
          labels: { ...labels, le: String(le) },
          value: counts[i],
        }),
      );
      out.push({
        suffix: "_bucket",
        labels: { ...labels, le: "+Inf" },
        value: count,
      });
      out.push({ suffix: "_sum", labels, value: sum });
      out.push({ suffix: "_count", labels, value: count });
    }
    return out;
  }
}

export class MetricsRegistry {
  private readonly metrics = new Map<string, Metric>();
  private defaultLabels: Labels = {};

  setDefaultLabels(labels: Labels): void {
    this.defaultLabels = labels;
  }

  // Get-or-create, so modules can declare their metrics without coordinating
  counter(name: string, help: string): Counter {
    return this.getOrCreate(name, () => new Counter(name, help), Counter);
  }

  gauge(name: string, help: string, collect?: GaugeCollect): Gauge {
    const gauge = this.getOrCreate(name, () => new Gauge(name, help), Gauge);
    if (collect) gauge.collect = collect;
    return gauge;
  }

  // A counter whose value is read on scrape instead of incremented
  collectedCounter(name: string, help: string, collect: GaugeCollect): Gauge {
    const gauge = this.getOrCreate(
      name,
      () => new Gauge(name, help, "counter"),
      Gauge,
    );
    gauge.collect = collect;
    return gauge;
  }

  histogram(name: string, help: string, buckets?: number[]): Histogram {
    return this.getOrCreate(
      name,
      () => new Histogram(name, help, buckets),
      Histogram,
    );
  }

  // Snapshot with the default labels applied; a failing collector skips only its own family
  collect(): MetricFamily[] {
    const families: MetricFamily[] = [];
    for (const metric of this.metrics.values()) {
      let samples: Sample[];
      try {
        samples = metric.samples();
      } catch {
        continue;
      }
      families.push({
        name: metric.name,
        help: metric.help,
        type: metric.type,
        samples: samples.map((sample) => ({
          ...sample,
          labels: { ...this.defaultLabels, ...sample.labels },
        })),
      });
    }
    return families;
  }

  private getOrCreate<T extends Metric>(
    name: string,
    create: () => T,
    kind: abstract new (...args: never[]) => T,
  ): T {
    const existing = this.metrics.get(name);
    if (existing) {
      if (!(existing instanceof kind))
        throw new Error(`Metric ${name} is already registered as another type`);
      return existing;
    }
    const metric = create();
    this.metrics.set(name, metric);
    return metric;
  }
}

// Joins snapshots from several processes; same-named families must share a type
export function mergeFamilies(lists: MetricFamily[][]): MetricFamily[] {
  const merged = new Map<string, MetricFamily>();
  for (const list of lists) {
    for (const family of list) {
      const existing = merged.get(family.name);
      if (!existing)
        merged.set(family.name, { ...family, samples: [...family.samples] });
      else if (existing.type === family.type)
        existing.samples.push(...family.samples);
    }
  }
  return [...merged.values()];
}

const escapeLabel = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
const escapeHelp = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n");

const formatValue = (value: number) =>
  Number.isNaN(value)
    ? "NaN"
    : value === Infinity
      ? "+Inf"
      : value === -Infinity
        ? "-Inf"
        : String(value);

// Prometheus text exposition format 0.0.4
export function renderMetrics(families: MetricFamily[]): string {
  const lines: string[] = [];
  for (const family of families) {
    lines.push(`# HELP ${family.name} ${escapeHelp(family.help)}`);
    lines.push(`# TYPE ${family.name} ${family.type}`);
    for (const sample of family.samples) {
      const labels = Object.entries(sample.labels)
        .map(([key, value]) => `${key}="${escapeLabel(value)}"`)
        .join(",");
      lines.push(
        `${family.name}${sample.suffix ?? ""}${labels ? `{${labels}}` : ""} ${formatValue(sample.value)}`,
      );
    }
  }
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

export const METRICS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";

// One registry per process
export const metrics = new MetricsRegistry();

// Memory, CPU and event loop delay of this process
export function registerProcessMetrics(registry: MetricsRegistry = metrics) {
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const startedAt = Date.now() / 1000;
  // Reset on a timer, not per scrape, so two scrapers don't shorten each other's window
  const window = setInterval(() => loop.reset(), 60_000);
  window.unref();

  registry.gauge(
    "process_resident_memory_bytes",
    "Resident memory size in bytes",
    () => process.memoryUsage().rss,
  );
  registry.gauge(
    "nodejs_heap_used_bytes",
    "V8 heap used in bytes",
    () => process.memoryUsage().heapUsed,
  );
  registry.collectedCounter(
    "process_cpu_seconds_total",
    "User and system CPU time spent in seconds",
    () => {
      const { user, system } = process.cpuUsage();
      return (user + system) / 1e6;
    },
  );
  registry.gauge(
    "process_start_time_seconds",
    "Start time of the process since the Unix epoch in seconds",
    () => startedAt,
  );
  registry.gauge(
    "nodejs_eventloop_delay_seconds",
    "Event loop delay over the current window of up to one minute",
    () => {
      const values: Array<[Labels, number]> = [
        [{ quantile: "0.5" }, loop.percentile(50) / 1e9],
        [{ quantile: "0.99" }, loop.percentile(99) / 1e9],
        [{ quantile: "1" }, loop.max / 1e9],
      ];
      return values.map(([labels, value]) => [
        labels,
        Number.isFinite(value) ? value : 0,
      ]);
    },
  );
  return () => {
    clearInterval(window);
    loop.disable();
  };
}
