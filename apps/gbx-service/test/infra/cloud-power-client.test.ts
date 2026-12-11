import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpCloudPowerClient } from "../../src/infra/http/cloud-power-client";

afterEach(() => vi.unstubAllGlobals());

describe("HTTP cloud power client", () => {
  it("posts an authorized empty JSON body and returns the response", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true, actions: 2 }));
    vi.stubGlobal("fetch", fetch);
    const client = new HttpCloudPowerClient("https://panel.example", "secret");

    await expect(client.tick()).resolves.toEqual({ ok: true, actions: 2 });
    expect(fetch).toHaveBeenCalledWith(
      new URL("/api/internal/cloud-power/tick", "https://panel.example"),
      expect.objectContaining({
        method: "POST",
        headers: {
          authorization: "Bearer secret",
          "content-type": "application/json",
        },
        body: "{}",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("returns the panel error for non-success responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: "Unavailable" }, { status: 503 }),
      ),
    );
    const client = new HttpCloudPowerClient("https://panel.example", "secret");
    await expect(client.tick()).resolves.toEqual({
      ok: false,
      error: "Unavailable",
    });
  });

  it("returns a network error without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connection failed");
      }),
    );
    const client = new HttpCloudPowerClient("https://panel.example", "secret");
    await expect(client.tick()).resolves.toEqual({
      ok: false,
      error: "connection failed",
    });
  });
});
