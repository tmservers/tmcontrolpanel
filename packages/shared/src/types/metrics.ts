// Prometheus-style metric snapshots, shared by the GBX service and the panel's metrics page

export type MetricLabels = Record<string, string>;
export type MetricType = "counter" | "gauge" | "histogram";

export interface MetricSample {
  // Appended to the family name, e.g. "_bucket" for histograms
  suffix?: string;
  labels: MetricLabels;
  value: number;
}

export interface MetricFamily {
  name: string;
  help: string;
  type: MetricType;
  samples: MetricSample[];
}

// One GBX node (container): its front and workers, merged
export interface NodeMetrics {
  nodeId: string;
  collectedAt: number;
  families: MetricFamily[];
}

export interface MetricsOverview {
  nodes: NodeMetrics[];
}
