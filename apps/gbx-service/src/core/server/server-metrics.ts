import { metrics } from "../metrics";
import type { ServerRegistry } from "./server-registry";

// Connection metrics of the servers this process runs
export function registerServerMetrics(registry: ServerRegistry): void {
  metrics.gauge(
    "tmcp_gbx_servers_managed",
    "Servers with a runtime in this process",
    () => registry.list().length,
  );
  metrics.gauge(
    "tmcp_gbx_servers_connected",
    "Servers connected to their dedicated server in this process",
    () => registry.list().filter((runtime) => runtime.isConnected).length,
  );
  const connects = metrics.counter(
    "tmcp_gbx_connects_total",
    "Successful connections to a dedicated server",
  );
  const disconnects = metrics.counter(
    "tmcp_gbx_disconnects_total",
    "Connections to a dedicated server that ended",
  );
  const reconnects = metrics.counter(
    "tmcp_gbx_reconnect_attempts_total",
    "Reconnects scheduled after a failed or lost connection",
  );
  registry.events.on("connect", () => connects.inc());
  registry.events.on("disconnect", () => disconnects.inc());
  registry.events.on("reconnect", (_serverId, type) => {
    if (type === "try") reconnects.inc();
  });
}
