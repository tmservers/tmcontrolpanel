import type { CloudPowerTickResponse } from "@tmcontrolpanel/shared";

export class HttpCloudPowerClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly timeoutMs = 120_000,
  ) {}

  async tick(): Promise<CloudPowerTickResponse> {
    let response: Response;
    try {
      response = await fetch(
        new URL("/api/internal/cloud-power/tick", this.baseUrl),
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${this.token}`,
            "content-type": "application/json",
          },
          body: "{}",
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    const body = (await response.json().catch(() => null)) as {
      ok?: unknown;
      skipped?: unknown;
      actions?: unknown;
      error?: unknown;
    } | null;
    if (!response.ok || typeof body?.ok !== "boolean") {
      return {
        ok: false,
        error:
          typeof body?.error === "string"
            ? body.error
            : `Panel answered with status ${response.status}`,
      };
    }
    return {
      ok: body.ok,
      ...(typeof body.skipped === "boolean" ? { skipped: body.skipped } : {}),
      ...(typeof body.actions === "number" ? { actions: body.actions } : {}),
      ...(typeof body.error === "string" ? { error: body.error } : {}),
    };
  }
}
