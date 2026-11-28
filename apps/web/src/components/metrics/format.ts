import { formatBytes, formatDuration } from "@/lib/utils";

const EMPTY = "—";

export const formatCount = (value: number | null) =>
  value === null ? EMPTY : value.toLocaleString();

export const formatSize = (bytes: number | null) =>
  bytes === null ? EMPTY : formatBytes(bytes, 1);

export const formatMs = (ms: number | null) =>
  ms === null
    ? EMPTY
    : `${ms.toLocaleString(undefined, { maximumFractionDigits: 1 })} ms`;

export const formatSeconds = (seconds: number | null) =>
  seconds === null
    ? EMPTY
    : `${seconds.toLocaleString(undefined, { maximumFractionDigits: 1 })} s`;

export const formatUptime = (startedAt: number | null, now: number) =>
  startedAt === null ? EMPTY : formatDuration(now - startedAt);
