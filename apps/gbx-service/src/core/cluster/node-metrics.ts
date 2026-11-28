import type {
  MetricFamily,
  MetricsOverview,
  NodeMetrics,
} from "@tmcontrolpanel/shared";
import { errorMessage } from "../errors";
import type { Logger } from "../logger";
import type { Clock } from "../ports";
import type { ServerGateway } from "./gateway";
import { clusterKeys, type ClusterStore } from "./protocol";

export interface NodeMetricsOptions {
  nodeId: string;
  collect: () => Promise<MetricFamily[]>;
  gateway: ServerGateway;
  clock: Clock;
  log: Logger;
  // Set in cluster mode: snapshots are shared through it so any front can show every node
  store?: ClusterStore;
  intervalMs?: number;
}

// Shares this node's metrics in Redis and assembles the overview of every node for the panel
export class NodeMetricsPublisher {
  private timer: NodeJS.Timeout | null = null;
  private publishing: Promise<void> | null = null;

  constructor(private readonly options: NodeMetricsOptions) {}

  start(): void {
    if (!this.options.store || this.timer) return;
    const interval = this.options.intervalMs ?? 15_000;
    const run = () => {
      this.publishing ??= this.publish(interval * 3).finally(() => {
        this.publishing = null;
      });
    };
    run();
    this.timer = setInterval(run, interval);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // A publish still running would write the key back after the delete
    await this.publishing;
    await this.options.store
      ?.deleteFlag(clusterKeys.metrics(this.options.nodeId))
      .catch(() => undefined);
  }

  // This node fresh, the others from their last shared snapshot (gone once it expires)
  async overview(): Promise<MetricsOverview> {
    const { nodeId, store, gateway } = this.options;
    const own = await this.snapshot();
    if (!store) return { nodes: [own] };

    let raw: (string | null)[];
    try {
      const { workers } = await gateway.overview();
      const peers = [...new Set(workers.map((worker) => worker.nodeId))]
        .filter((id) => id !== nodeId)
        .sort();
      raw = await store.owners(peers.map((id) => clusterKeys.metrics(id)));
    } catch (error) {
      // Redis trouble shouldn't hide this node's own metrics
      this.options.log.warn(
        { err: errorMessage(error) },
        "Could not read the metrics of other nodes",
      );
      return { nodes: [own] };
    }
    const others = raw.flatMap((value) => {
      if (!value) return [];
      try {
        return [JSON.parse(value) as NodeMetrics];
      } catch {
        return [];
      }
    });
    return { nodes: [own, ...others] };
  }

  private async snapshot(): Promise<NodeMetrics> {
    return {
      nodeId: this.options.nodeId,
      collectedAt: this.options.clock.now(),
      families: await this.options.collect(),
    };
  }

  private async publish(ttlMs: number) {
    const { store, nodeId, log } = this.options;
    try {
      const snapshot = await this.snapshot();
      await store!.setFlag(
        clusterKeys.metrics(nodeId),
        JSON.stringify(snapshot),
        ttlMs,
      );
    } catch (error) {
      log.warn(
        { err: errorMessage(error) },
        "Could not share the node metrics snapshot",
      );
    }
  }
}
