"use client";

import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import {
  ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCloudServerMetrics } from "@/hooks/use-cloud-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import type { CloudMetricPoint } from "@/lib/cloud/types";
import { formatBytes, getErrorMessage } from "@/lib/utils";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

const RANGES = [
  { hours: 1, label: "Last hour" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 168, label: "Last 7 days" },
];

const CPU_CONFIG: ChartConfig = {
  cpu: { label: "CPU", color: "var(--color-chart-1)" },
};

const NETWORK_CONFIG: ChartConfig = {
  in: { label: "Network in", color: "var(--color-chart-1)" },
  out: { label: "Network out", color: "var(--color-chart-2)" },
};

const rangeStart = (hours: number) => new Date(Date.now() - hours * 3_600_000);

// One row per timestamp, with a column for each series
function toRows(series: Record<string, CloudMetricPoint[]>) {
  const rows = new Map<number, Record<string, number>>();
  for (const [key, points] of Object.entries(series)) {
    for (const point of points) {
      const timestamp = new Date(point.timestamp).getTime();
      const row = rows.get(timestamp) ?? { timestamp };
      row[key] = point.value;
      rows.set(timestamp, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.timestamp - b.timestamp);
}

function MetricChart({
  title,
  config,
  rows,
  hours,
  format,
  domain,
}: {
  title: string;
  config: ChartConfig;
  rows: Record<string, number>[];
  hours: number;
  format: (value: number) => string;
  domain?: [number, number];
}) {
  const formatTick = (timestamp: number) =>
    new Date(timestamp).toLocaleString(
      "en-US",
      hours > 24
        ? { month: "short", day: "numeric" }
        : { hour: "2-digit", minute: "2-digit" },
    );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <ChartContainer config={config} className="h-64 w-full">
        <AreaChart accessibilityLayer data={rows}>
          <CartesianGrid />
          <YAxis domain={domain} tickFormatter={format} />
          <XAxis
            dataKey="timestamp"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={32}
            tickFormatter={formatTick}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  new Date(payload?.[0]?.payload?.timestamp).toLocaleString()
                }
                formatter={(value, name) => (
                  <div className="flex flex-1 justify-between gap-2">
                    <span className="text-muted-foreground">
                      {config[String(name)]?.label}
                    </span>
                    <span className="font-mono font-medium tabular-nums">
                      {format(Number(value))}
                    </span>
                  </div>
                )}
              />
            }
          />
          {Object.keys(config).map((key) => (
            <Area
              key={key}
              dataKey={key}
              type="linear"
              fill={`var(--color-${key})`}
              fillOpacity={0.3}
              stroke={`var(--color-${key})`}
            />
          ))}
          <ChartLegend content={<ChartLegendContent />} />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

export default function CloudServerMetricsModal({
  data,
}: DefaultModalProps<{
  projectId: string;
  serverId: string;
  serverName: string;
}>) {
  // The start is part of the query key, so it only moves when the range changes
  const [range, setRange] = useState(() => ({
    hours: 24,
    start: rangeStart(24),
  }));

  const metrics = useCloudServerMetrics(
    data?.projectId ?? "",
    data?.serverId ?? "",
    range.start,
    undefined,
    !!data,
  );
  useQueryErrorToast(metrics.error, "Failed to fetch metrics");

  if (!data) return null;

  const cpu = toRows({ cpu: metrics.data?.cpuPercent ?? [] });
  const network = toRows({
    in: metrics.data?.networkInBytes ?? [],
    out: metrics.data?.networkOutBytes ?? [],
  });

  return (
    <ModalContent className="sm:max-w-[min(64rem,calc(100vw-2rem))]">
      <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 pr-6">
        <DialogTitle>Metrics for {data.serverName}</DialogTitle>
        <Select
          value={String(range.hours)}
          onValueChange={(value) =>
            setRange({
              hours: Number(value),
              start: rangeStart(Number(value)),
            })
          }
        >
          <SelectTrigger size="sm" className="w-40" aria-label="Time range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-9999">
            {RANGES.map(({ hours, label }) => (
              <SelectItem key={hours} value={String(hours)}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </DialogHeader>

      {metrics.error ? (
        <p role="alert" className="text-sm text-destructive">
          Failed to get metrics: {getErrorMessage(metrics.error)}
        </p>
      ) : metrics.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading metrics...</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <MetricChart
            title="CPU usage"
            config={CPU_CONFIG}
            rows={cpu}
            hours={range.hours}
            format={(value) => `${Number(value.toFixed(1))}%`}
            domain={[0, 100]}
          />
          <MetricChart
            title="Network traffic per interval"
            config={NETWORK_CONFIG}
            rows={network}
            hours={range.hours}
            format={(value) => formatBytes(value, 1)}
          />
        </div>
      )}
    </ModalContent>
  );
}
