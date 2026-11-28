import type { FastifyInstance } from "fastify";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { LocalGateway } from "../../src/core/cluster/gateway";
import { MetricsRegistry } from "../../src/core/metrics";
import { ServerRegistry } from "../../src/core/server/server-registry";
import { buildApp, type AppOptions } from "../../src/http/app";
import { listenMetrics } from "../../src/http/metrics";
import { TicketVerifier } from "../../src/http/ws/ticket-verifier";
import { createHarness } from "../fakes/harness";
import { silentLogger } from "../fakes/logger";
import { SERVICE_TOKEN, TICKET_SECRET } from "./app-fixture";

const TOKEN = "metrics-token-".padEnd(40, "z");

const collect = async () => {
  const registry = new MetricsRegistry();
  registry.gauge("test_family", "help", () => 42);
  return registry.collect();
};

describe("GET /metrics on the service port", () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function setup(metrics?: AppOptions["metrics"]) {
    const h = await createHarness();
    const registry = new ServerRegistry({
      servers: h.servers,
      createRuntime: () => h.runtime,
      log: silentLogger,
    });
    app = await buildApp({
      gateway: new LocalGateway(registry, silentLogger),
      log: silentLogger,
      serviceToken: SERVICE_TOKEN,
      tickets: new TicketVerifier(TICKET_SECRET, h.clock),
      metrics,
    });
    return app;
  }

  const scrape = (app: FastifyInstance, token?: string) =>
    app.inject({
      method: "GET",
      url: "/metrics",
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  it("requires the metrics token, not the service token", async () => {
    const app = await setup({ token: TOKEN, collect });
    expect((await scrape(app)).statusCode).toBe(401);
    expect((await scrape(app, `${TOKEN}nope`)).statusCode).toBe(401);
    expect((await scrape(app, SERVICE_TOKEN)).statusCode).toBe(401);
  });

  it("serves the exposition format with the right token", async () => {
    const app = await setup({ token: TOKEN, collect });
    const res = await scrape(app, TOKEN);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain; version=0.0.4");
    expect(res.body).toContain("# TYPE test_family gauge\ntest_family 42\n");
  });

  it("has no route without the metrics option", async () => {
    const app = await setup();
    expect((await scrape(app, TOKEN)).statusCode).toBe(404);
  });
});

describe("listenMetrics", () => {
  let server: Server | undefined;
  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve) ?? resolve(null));
    server = undefined;
  });

  async function listen(source = collect) {
    server = await listenMetrics("127.0.0.1", 0, source);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it("serves /metrics without auth", async () => {
    const res = await fetch(`${await listen()}/metrics`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("version=0.0.4");
    expect(await res.text()).toContain("test_family 42");
  });

  it("answers 404 for other paths", async () => {
    const res = await fetch(`${await listen()}/health`);
    expect(res.status).toBe(404);
  });

  it("answers 500 when collecting fails", async () => {
    const url = await listen(async () => {
      throw new Error("boom");
    });
    expect((await fetch(`${url}/metrics`)).status).toBe(500);
  });
});
