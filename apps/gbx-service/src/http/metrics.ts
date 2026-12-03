import type { FastifyInstance } from "fastify";
import { createServer, type Server } from "node:http";
import {
  metrics,
  METRICS_CONTENT_TYPE,
  renderMetrics,
  type MetricFamily,
} from "../core/metrics";
import { requireServiceToken } from "./service-auth";

export type CollectMetrics = () => Promise<MetricFamily[]>;

const httpRequests = metrics.counter(
  "tmcp_http_requests_total",
  "HTTP requests handled, by method, route and status",
);
const httpDuration = metrics.histogram(
  "tmcp_http_request_duration_seconds",
  "HTTP request latency in seconds, by method and route",
);

// Counts every request by its route template, so ids in the path don't create new series
export function instrumentHttp(app: FastifyInstance): void {
  const started = new WeakMap<object, number>();
  app.addHook("onRequest", async (request) => {
    started.set(request, performance.now());
  });
  app.addHook("onResponse", async (request, reply) => {
    const start = started.get(request);
    const route = request.routeOptions.url ?? "unmatched";
    const method = request.method;
    httpRequests.inc({ method, route, status: String(reply.statusCode) });
    if (start !== undefined)
      httpDuration.observe((performance.now() - start) / 1000, {
        method,
        route,
      });
  });
}

// GET /metrics on the service port, behind its own bearer token
export function metricsRoute(
  app: FastifyInstance,
  token: string,
  collect: CollectMetrics,
): void {
  app.get(
    "/metrics",
    { onRequest: requireServiceToken(token) },
    async (_request, reply) =>
      reply
        .header("content-type", METRICS_CONTENT_TYPE)
        .send(renderMetrics(await collect())),
  );
}

// Unauthenticated metrics-only listener, meant for an internal interface
export async function listenMetrics(
  host: string,
  port: number,
  collect: CollectMetrics,
): Promise<Server> {
  const server = createServer((request, response) => {
    const path = request.url?.split("?")[0];
    if (request.method !== "GET" || path !== "/metrics") {
      response.writeHead(404).end();
      return;
    }
    collect().then(
      (families) =>
        response
          .writeHead(200, { "content-type": METRICS_CONTENT_TYPE })
          .end(renderMetrics(families)),
      () => response.writeHead(500).end(),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  return server;
}
