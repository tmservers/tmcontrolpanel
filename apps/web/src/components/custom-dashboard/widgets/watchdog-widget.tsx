"use client";

import { ServerWatchdogPanel } from "@/components/watchdog/watchdog-panel";
import type { WidgetProps } from "./types";

export default function WatchdogWidget({ serverId }: WidgetProps) {
  return <ServerWatchdogPanel serverId={serverId} />;
}
