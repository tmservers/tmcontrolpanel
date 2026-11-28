import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mergeFamilies,
  MetricsRegistry,
  renderMetrics,
} from "../../src/core/metrics";

describe("MetricsRegistry", () => {
  let registry: MetricsRegistry;
  beforeEach(() => {
    registry = new MetricsRegistry();
  });

  const samples = (name: string) =>
    registry.collect().find((family) => family.name === name)?.samples;

  it("counts per label set, regardless of label order", () => {
    const counter = registry.counter("c_total", "help");
    counter.inc({ a: "1", b: "2" });
    counter.inc({ b: "2", a: "1" }, 4);
    counter.inc({ a: "other", b: "2" });
    expect(samples("c_total")).toEqual([
      { labels: { a: "1", b: "2" }, value: 5 },
      { labels: { a: "other", b: "2" }, value: 1 },
    ]);
  });

  it("sets, increments and decrements a gauge", () => {
    const gauge = registry.gauge("g", "help");
    gauge.set(10, { a: "1" });
    gauge.inc({ a: "1" }, 5);
    gauge.dec({ a: "1" });
    gauge.dec({ a: "2" }, 3);
    expect(samples("g")).toEqual([
      { labels: { a: "1" }, value: 14 },
      { labels: { a: "2" }, value: -3 },
    ]);
  });

  it("reads collected gauges on every scrape, as a number or labelled list", () => {
    let current = 1;
    registry.gauge("single", "help", () => current);
    registry.gauge("many", "help", () => [
      [{ q: "a" }, 2],
      [{ q: "b" }, 3],
    ]);
    expect(samples("single")).toEqual([{ labels: {}, value: 1 }]);
    current = 7;
    expect(samples("single")).toEqual([{ labels: {}, value: 7 }]);
    expect(samples("many")).toEqual([
      { labels: { q: "a" }, value: 2 },
      { labels: { q: "b" }, value: 3 },
    ]);
  });

  it("renders a collected counter with the counter type", () => {
    registry.collectedCounter("x_total", "help", () => 3);
    expect(renderMetrics(registry.collect())).toBe(
      "# HELP x_total help\n# TYPE x_total counter\nx_total 3\n",
    );
  });

  it("renders cumulative histogram buckets with sum and count", () => {
    const histogram = registry.histogram("h", "help", [1, 5]);
    for (const value of [0.5, 1, 3, 10]) histogram.observe(value);
    const text = renderMetrics(registry.collect());
    expect(text).toContain("# TYPE h histogram\n");
    expect(text).toContain('h_bucket{le="1"} 2\n');
    expect(text).toContain('h_bucket{le="5"} 3\n');
    expect(text).toContain('h_bucket{le="+Inf"} 4\n');
    expect(text).toContain("h_sum 14.5\n");
    expect(text).toContain("h_count 4\n");
  });

  it("observes elapsed seconds with merged timer labels", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const histogram = registry.histogram("h", "help", [1, 5]);
    const stop = histogram.startTimer({ a: "1" });
    now.mockReturnValue(3000);
    stop({ b: "2" });
    now.mockRestore();
    expect(samples("h")).toContainEqual({
      suffix: "_sum",
      labels: { a: "1", b: "2" },
      value: 2,
    });
  });

  it("applies default labels and lets sample labels override them", () => {
    registry.setDefaultLabels({ node: "n1", worker: "front" });
    const gauge = registry.gauge("g", "help");
    gauge.set(1);
    gauge.set(0, { worker: "2" });
    expect(samples("g")).toEqual([
      { labels: { node: "n1", worker: "front" }, value: 1 },
      { labels: { node: "n1", worker: "2" }, value: 0 },
    ]);
  });

  it("returns the same instance by name and rejects a type clash", () => {
    const counter = registry.counter("c", "help");
    const gauge = registry.gauge("g", "help");
    const histogram = registry.histogram("h", "help");
    expect(registry.counter("c", "help")).toBe(counter);
    expect(registry.gauge("g", "help")).toBe(gauge);
    expect(registry.histogram("h", "help")).toBe(histogram);
    expect(() => registry.gauge("c", "help")).toThrow(/another type/);
    expect(() => registry.counter("h", "help")).toThrow(/another type/);
    expect(() => registry.histogram("g", "help")).toThrow(/another type/);
  });

  it("skips only the family whose collector throws", () => {
    registry.gauge("bad", "help", () => {
      throw new Error("boom");
    });
    registry.gauge("good", "help", () => 1);
    expect(registry.collect().map((family) => family.name)).toEqual(["good"]);
  });
});

describe("mergeFamilies and renderMetrics", () => {
  const snapshot = (worker: string) => {
    const registry = new MetricsRegistry();
    registry.setDefaultLabels({ worker });
    registry.counter("c_total", "help").inc();
    return registry.collect();
  };

  it("joins same-named families under one HELP and TYPE", () => {
    const first = snapshot("1");
    const text = renderMetrics(mergeFamilies([first, snapshot("2")]));
    expect(text).toBe(
      [
        "# HELP c_total help",
        "# TYPE c_total counter",
        'c_total{worker="1"} 1',
        'c_total{worker="2"} 1',
        "",
      ].join("\n"),
    );
    // The input snapshot is left alone
    expect(first[0].samples).toHaveLength(1);
  });

  it("ignores a same-named family of another type", () => {
    const other = new MetricsRegistry();
    other.gauge("c_total", "help").set(9);
    const merged = mergeFamilies([snapshot("1"), other.collect()]);
    expect(merged).toHaveLength(1);
    expect(merged[0].type).toBe("counter");
    expect(merged[0].samples).toHaveLength(1);
  });

  it("escapes label values", () => {
    const registry = new MetricsRegistry();
    registry.gauge("g", "help").set(1, { a: 'back\\slash "q"\nline' });
    expect(renderMetrics(registry.collect())).toContain(
      'g{a="back\\\\slash \\"q\\"\\nline"} 1\n',
    );
  });

  it("formats non-finite values", () => {
    const registry = new MetricsRegistry();
    const gauge = registry.gauge("g", "help");
    gauge.set(NaN, { v: "nan" });
    gauge.set(Infinity, { v: "inf" });
    gauge.set(-Infinity, { v: "neg" });
    const text = renderMetrics(registry.collect());
    expect(text).toContain('g{v="nan"} NaN\n');
    expect(text).toContain('g{v="inf"} +Inf\n');
    expect(text).toContain('g{v="neg"} -Inf\n');
  });
});
