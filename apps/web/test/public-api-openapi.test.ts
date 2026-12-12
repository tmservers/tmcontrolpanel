import { GET } from "@/app/api/v1/openapi.json/route";
import {
  buildOpenApiDocument,
  TAG_DESCRIPTIONS,
} from "@/lib/public-api/openapi";
import {
  type ApiEndpoint,
  publicApiEndpoints,
} from "@tmcontrolpanel/shared/public-api";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type Operation = {
  operationId: string;
  tags: string[];
  summary?: string;
  servers?: { url: string }[];
  "x-required-scope"?: string;
  parameters?: { in: string; name: string }[];
  responses: Record<string, unknown>;
};

const doc = buildOpenApiDocument();

function operations(): Operation[] {
  return Object.values(doc.paths ?? {}).flatMap((item) =>
    Object.values(item as Record<string, Operation>),
  );
}

const OAUTH_IDS = [
  "oauthAuthorize",
  "oauthMetadata",
  "oauthRevoke",
  "oauthToken",
];
const V1 = path.resolve(__dirname, "../src/app/api/v1");

// Every route.ts under api/v1 as `method /path`, with [param] as {param}
function routes(dir = ""): string[] {
  return readdirSync(path.join(V1, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) return routes(rel);
      if (entry.name !== "route.ts") return [];
      const url = `/${path
        .dirname(rel)
        .split(path.sep)
        .filter((seg) => seg !== ".")
        .map((seg) => seg.replace(/^\[(\w+)\]$/, "{$1}"))
        .join("/")}`;
      const source = readFileSync(path.join(V1, rel), "utf8");
      return [
        ...source.matchAll(
          /export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g,
        ),
      ].map((m) => `${m[1].toLowerCase()} ${url}`);
    },
  );
}

describe("public API OpenAPI document", () => {
  it("documents every contract endpoint once", () => {
    expect(
      operations()
        .map((o) => o.operationId)
        .filter((id) => !OAUTH_IDS.includes(id))
        .sort(),
    ).toEqual(publicApiEndpoints.map((e) => e.id).sort());
  });

  // The documentation routes are the only /api/v1 handlers that are not endpoints
  it("documents every route file under /api/v1", () => {
    const skip = ["get /openapi.json", "get /docs", "get /docs/scalar.js"];
    const documented = Object.entries(doc.paths ?? {}).flatMap(
      ([route, item]) =>
        Object.keys(item as object)
          .filter((m) => ["get", "post", "put", "patch", "delete"].includes(m))
          .map((m) => `${m} ${route}`),
    );
    const files = routes().filter((r) => !skip.includes(r));
    expect(files.length).toBeGreaterThan(100);
    for (const route of files) expect(documented, route).toContain(route);
  });

  it("gives every operation a summary, a tag with a description and an error response", () => {
    const tags = new Map(
      (doc.tags ?? []).map((tag) => [tag.name, tag.description]),
    );
    for (const op of operations()) {
      expect(op.summary, op.operationId).toBeTruthy();
      expect(op.tags, op.operationId).toHaveLength(1);
      expect(tags.get(op.tags[0]), op.tags[0]).toBeTruthy();
      // The consent screen is a page: errors show there or redirect with `error`
      if (op.operationId === "oauthAuthorize") continue;
      expect(
        Object.keys(op.responses).some((code) => Number(code) >= 400),
        op.operationId,
      ).toBe(true);
    }
    expect(Object.keys(TAG_DESCRIPTIONS).sort()).toEqual(
      [...tags.keys()].sort(),
    );
  });

  it("has an example for every tag", () => {
    type Content = { content?: Record<string, { example?: unknown }> };
    const withExample = new Set<string>();
    for (const op of operations()) {
      const ok = (op.responses["200"] ?? op.responses["201"]) as Content;
      const body = (op as { requestBody?: Content }).requestBody;
      if (
        ok?.content?.["application/json"]?.example !== undefined ||
        body?.content?.["application/json"]?.example !== undefined
      ) {
        withExample.add(op.tags[0]);
      }
    }
    for (const tag of doc.tags ?? []) {
      expect(withExample, tag.name).toContain(tag.name);
    }
  });

  it("documents the OAuth flow as its own tag with its own server", () => {
    const oauth = operations().filter((o) => o.tags[0] === "OAuth");
    expect(oauth.map((o) => o.operationId).sort()).toEqual(OAUTH_IDS);
    expect(Object.keys(doc.paths ?? {})).toEqual(
      expect.arrayContaining([
        "/oauth/authorize",
        "/oauth/token",
        "/oauth/revoke",
        "/.well-known/oauth-authorization-server",
      ]),
    );
    for (const op of oauth) expect(op.servers).toEqual([{ url: "/" }]);
  });

  it("requires a bearer key", () => {
    expect(doc.security).toEqual([{ apiKey: [] }]);
    expect(doc.components?.securitySchemes?.apiKey).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
  });

  it("lists the scope and the auth failures on each operation", () => {
    for (const endpoint of publicApiEndpoints.filter(
      (e: ApiEndpoint) => e.auth !== "none",
    )) {
      const op = doc.paths?.[endpoint.path]?.[endpoint.method] as Operation;
      expect(op["x-required-scope"]).toBe(endpoint.scope ?? undefined);
      expect(Object.keys(op.responses)).toEqual(
        expect.arrayContaining([String(endpoint.status), "401", "403", "429"]),
      );
    }
  });

  it("documents open endpoints without a key", () => {
    const op = doc.paths?.["/meta"]?.get as Operation & { security?: unknown };
    expect(op.security).toEqual([]);
    expect(op["x-required-scope"]).toBeUndefined();
    expect(Object.keys(op.responses).sort()).toEqual(["200", "429"]);
  });

  it("declares path parameters", () => {
    const op = doc.paths?.["/servers/{serverId}/players/{login}/kick"]
      ?.post as Operation;
    expect(
      op.parameters?.filter((p) => p.in === "path").map((p) => p.name),
    ).toEqual(["serverId", "login"]);
  });

  it("only requires a body that has required fields", () => {
    const body = (path: string) =>
      (doc.paths?.[path]?.post as { requestBody?: { required?: boolean } })
        .requestBody;
    expect(body("/servers/{serverId}/players/{login}/kick")?.required).toBe(
      false,
    );
    expect(body("/servers/{serverId}/jukebox")?.required).toBe(true);
  });

  it("resolves every schema reference", () => {
    const schemas = doc.components?.schemas ?? {};
    const refs = [
      ...JSON.stringify(doc).matchAll(/"#\/components\/schemas\/([^"]+)"/g),
    ].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(schemas, ref).toHaveProperty(ref);
    expect(Object.keys(schemas)).toEqual(
      expect.arrayContaining([
        "Error",
        "Server",
        "Map",
        "Match",
        "MatchDetail",
      ]),
    );
  });

  // Importers like Bruno, Postman and Insomnia can't call a relative server URL
  it("serves an absolute server URL for the caller's origin", async () => {
    const direct = await GET(
      new Request("http://localhost:3000/api/v1/openapi.json"),
    ).json();
    expect(direct.servers).toEqual([{ url: "http://localhost:3000/api/v1" }]);

    const proxied = await GET(
      new Request("http://internal:3000/api/v1/openapi.json", {
        headers: {
          "x-forwarded-host": "panel.example.com, internal",
          "x-forwarded-proto": "https",
        },
      }),
    ).json();
    expect(proxied.servers).toEqual([
      { url: "https://panel.example.com/api/v1" },
    ]);
    expect(proxied.paths["/servers"]).toEqual(direct.paths["/servers"]);
    // OAuth sits at the panel root, outside /api/v1
    expect(direct.paths["/oauth/token"].post.servers).toEqual([
      { url: "http://localhost:3000" },
    ]);
    expect(proxied.paths["/oauth/token"].post.servers).toEqual([
      { url: "https://panel.example.com" },
    ]);
  });
});
