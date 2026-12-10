import type { CloudPowerTickResponse } from "@tmcontrolpanel/shared";
import type { Logger } from "./logger";
import type { Clock } from "./ports";

export interface CloudPowerClient {
  tick(): Promise<CloudPowerTickResponse>;
}

export interface CloudPowerTickerOptions {
  client: CloudPowerClient;
  clock: Clock;
  log: Logger;
  intervalMs?: number;
}

export class CloudPowerTicker {
  private timer: unknown = null;
  private stopped = true;

  constructor(private readonly options: CloudPowerTickerOptions) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.options.clock.clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.timer = this.options.clock.setTimeout(
      () => void this.runTick(),
      this.options.intervalMs ?? 60_000,
    );
  }

  private async runTick(): Promise<void> {
    this.timer = null;
    try {
      const result = await this.options.client.tick();
      if (!result.ok) {
        this.options.log.warn(
          { error: result.error },
          "Cloud power tick failed",
        );
      } else if (result.actions && result.actions > 0) {
        this.options.log.info(
          { actions: result.actions },
          "Cloud power actions completed",
        );
      }
    } catch (error) {
      this.options.log.warn({ err: error }, "Cloud power tick failed");
    }
    if (!this.stopped) this.schedule();
  }
}
