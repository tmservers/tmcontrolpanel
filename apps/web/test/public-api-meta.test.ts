import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  takeToken: vi.fn(),
  config: { DISCORD_BOT: { URL: "https://discord.tmcontrolpanel.com" } },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/ratelimiter", () => ({ takeRateLimitToken: mocks.takeToken }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/config", () => ({ default: mocks.config }));

import { GET } from "@/app/api/v1/meta/route";
import { API_KEY_SCOPES } from "@tmcontrolpanel/shared";
import { PUBLIC_API_VERSION } from "@tmcontrolpanel/shared/public-api";
import { NextRequest } from "next/server";
import { version } from "../package.json";

function req(headers: Record<string, string> = {}) {
  return new NextRequest("https://panel.example.com/api/v1/meta", {
    headers,
  });
}

beforeEach(() => {
  mocks.takeToken.mockReset();
  mocks.takeToken.mockResolvedValue({ allowed: true, retryAfterMs: 0 });
  mocks.config.DISCORD_BOT.URL = "https://discord.tmcontrolpanel.com";
});

describe("GET /api/v1/meta", () => {
  it("describes the panel without a key", async () => {
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(await res.json()).toEqual({
      name: "TMControlPanel",
      version,
      apiVersion: PUBLIC_API_VERSION,
      scopes: [...API_KEY_SCOPES],
      oauth: {
        metadataUrl:
          "https://panel.example.com/.well-known/oauth-authorization-server",
      },
      discordBot: { enabled: true, url: "https://discord.tmcontrolpanel.com" },
      branding: {
        name: "TMControlPanel",
        iconUrl: "https://panel.example.com/branding/icon.svg",
      },
    });
  });

  it("reports the Discord bot as disabled when DISCORD_BOT_URL is empty", async () => {
    mocks.config.DISCORD_BOT.URL = "";
    const body = await (await GET(req())).json();
    expect(body.discordBot).toEqual({ enabled: false, url: null });
    expect(body.oauth).toBeNull();
  });

  it("returns only the documented public fields", async () => {
    const body = await (await GET(req())).json();
    expect(Object.keys(body).sort()).toEqual(
      [
        "apiVersion",
        "branding",
        "discordBot",
        "name",
        "oauth",
        "scopes",
        "version",
      ].sort(),
    );
    expect(JSON.stringify(body)).not.toMatch(
      /secret|token|password|DATABASE|REDIS|tmcp_/i,
    );
  });

  it("rate limits per client IP", async () => {
    await GET(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }));
    expect(mocks.takeToken).toHaveBeenCalledWith(
      expect.objectContaining({ key: "api-ip:getMeta:203.0.113.7" }),
    );

    mocks.takeToken.mockResolvedValue({ allowed: false, retryAfterMs: 2500 });
    const res = await GET(req({ "x-real-ip": "203.0.113.8" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3");
    expect((await res.json()).error.code).toBe("RateLimited");
  });
});
