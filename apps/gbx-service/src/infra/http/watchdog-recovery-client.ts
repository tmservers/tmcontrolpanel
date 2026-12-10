import type {
  WatchdogRecoveryRequest,
  WatchdogRecoveryResponse,
} from "@tmcontrolpanel/shared";
import type { WatchdogRecoveryClient } from "../../core/server/watchdog";

// Calls the panel's internal watchdog route, which runs the restart or reset through the cloud provider
export class HttpWatchdogRecoveryClient implements WatchdogRecoveryClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    // An SSH restart waits for the container to come back up
    private readonly timeoutMs = 120_000,
  ) {}

  async recover(
    request: WatchdogRecoveryRequest,
  ): Promise<WatchdogRecoveryResponse> {
    const response = await fetch(
      new URL("/api/internal/watchdog", this.baseUrl),
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );
    const body = (await response.json().catch(() => null)) as {
      ok?: unknown;
      error?: unknown;
    } | null;
    const error =
      typeof body?.error === "string"
        ? body.error
        : response.ok
          ? undefined
          : `Panel answered with status ${response.status}`;
    return {
      ok: response.ok && body?.ok === true,
      ...(error ? { error } : {}),
    };
  }
}
