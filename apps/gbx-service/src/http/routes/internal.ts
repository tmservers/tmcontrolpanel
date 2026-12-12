import {
  chatConfigBodySchema,
  chatMessageBodySchema,
  clusterClaimBodySchema,
  clusterMoveBodySchema,
  commandBodySchema,
  gbxCallBodySchema,
  gbxMulticallBodySchema,
  mapsBodySchema,
  matchSettingsBodySchema,
  panelEventBodySchema,
  pauseBodySchema,
  pluginCommandBodySchema,
  pluginEventBodySchema,
  pointsBodySchema,
  scriptNameBodySchema,
  scriptSettingsBodySchema,
  serverLifecycleEventSchema,
  uiModulesApplyBodySchema,
  uiModulesResetBodySchema,
  webhookTestBodySchema,
  type ApiSuccess,
  type MetricsOverview,
  type WebhookTestBody,
  type WebhookTestResult,
} from "@tmcontrolpanel/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ServerGateway } from "../../core/cluster/gateway";
import { AppError } from "../../core/errors";
import { isPassthroughAllowed } from "../../core/gbx/allowlist";
import { parse } from "../errors";
import { requireServiceToken } from "../service-auth";

const serverParams = z.object({ id: z.string().min(1) });
const webhookParams = z.object({ webhookId: z.string().min(1) });
const playerParams = serverParams.extend({ login: z.string().min(1) });
const teamParams = serverParams.extend({
  teamId: z.coerce.number().int().min(0),
});

const ok = <T>(data: T): ApiSuccess<T> => ({ data });

function assertAllowed(method: string) {
  if (!isPassthroughAllowed(method)) {
    throw new AppError(
      "MethodNotAllowed",
      `Method ${method} is not allowed through the passthrough`,
    );
  }
}

export async function internalRoutes(
  app: FastifyInstance,
  opts: {
    gateway: ServerGateway;
    serviceToken: string;
    webhooks?: {
      test(
        webhookId: string,
        server?: WebhookTestBody["server"],
      ): Promise<WebhookTestResult>;
    };
    metricsOverview?: () => Promise<MetricsOverview>;
  },
) {
  const { gateway } = opts;
  app.addHook("onRequest", requireServiceToken(opts.serviceToken));
  // Metrics of every node for the panel's admin page, independent of METRICS_TOKEN
  const { metricsOverview } = opts;
  if (metricsOverview)
    app.get("/internal/metrics", async () => ok(await metricsOverview()));
  app.get("/internal/cluster", async () => ok(await gateway.overview()));
  app.post("/internal/cluster/servers/:id/move", async (req) => {
    const { id } = parse(serverParams, req.params);
    const { workerId } = parse(clusterMoveBodySchema, req.body);
    await gateway.control({ action: "move", serverId: id, workerId });
    return ok(null);
  });
  app.post("/internal/cluster/servers/:id/claim", async (req) => {
    const { id } = parse(serverParams, req.params);
    const { workerId } = parse(clusterClaimBodySchema, req.body ?? {});
    await gateway.control({ action: "claim", serverId: id, workerId });
    return ok(null);
  });
  for (const action of ["hold", "unhold"] as const) {
    app.post(`/internal/cluster/servers/:id/${action}`, async (req) => {
      const { id } = parse(serverParams, req.params);
      await gateway.control({ action, serverId: id });
      return ok(null);
    });
  }
  app.post("/internal/cluster/workers/:workerId/restart", async (req) => {
    const { workerId } = parse(
      z.object({ workerId: z.string().min(1) }),
      req.params,
    );
    await gateway.control({ action: "restartWorker", workerId });
    return ok(null);
  });
  app.get("/internal/servers", async () => ok(await gateway.list()));
  app.get("/internal/servers/:id", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "status"));
  });
  app.get("/internal/servers/:id/live", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "snapshot"));
  });
  app.post("/internal/servers/:id/reconnect", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "reconnect"));
  });
  app.post("/internal/servers/:id/stop-reconnect", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "stopReconnect"));
  });
  app.post("/internal/servers/:id/watchdog/acknowledge", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "acknowledgeWatchdog"));
  });
  app.post("/internal/servers/:id/disconnect", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "disconnect"));
  });
  app.post("/internal/servers/:id/manialinks/resend", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "resendManialinks"));
  });
  app.post("/internal/servers/:id/controller-ui/clear", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "clearControllerUi"));
  });
  app.post("/internal/servers/:id/plugins/reload", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "reloadPlugins"));
  });
  app.post("/internal/servers/:id/plugin-events", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(pluginEventBodySchema, req.body);
    return ok(
      await gateway.call(id, "pluginEvent", {
        source: args.source,
        name: args.name,
        payload: args.payload,
      }),
    );
  });
  app.post("/internal/servers/:id/commands", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(commandBodySchema, req.body);
    return ok(await gateway.call(id, "command", args));
  });
  app.post("/internal/servers/:id/plugin-commands", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(pluginCommandBodySchema, req.body);
    return ok(await gateway.call(id, "pluginCommand", args));
  });
  app.post("/internal/servers/:id/gbx/call", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(gbxCallBodySchema, req.body);
    assertAllowed(args.method);
    return ok(await gateway.call(id, "gbxCall", args));
  });
  app.post("/internal/servers/:id/gbx/multicall", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(gbxMulticallBodySchema, req.body);
    args.calls.forEach((call) => assertAllowed(call.method));
    return ok(await gateway.call(id, "gbxMulticall", args));
  });
  app.post("/internal/servers/:id/chat", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(chatMessageBodySchema, req.body);
    return ok(await gateway.call(id, "chat", args));
  });
  app.put("/internal/servers/:id/chat-config", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(chatConfigBodySchema, req.body);
    return ok(await gateway.call(id, "chatConfig", args));
  });
  app.post("/internal/servers/:id/script", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(scriptNameBodySchema, req.body);
    return ok(await gateway.call(id, "script", args));
  });
  app.post("/internal/servers/:id/match-settings/load", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(matchSettingsBodySchema, req.body);
    return ok(await gateway.call(id, "loadMatchSettings", args));
  });
  app.put("/internal/servers/:id/script-settings", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(scriptSettingsBodySchema, req.body);
    return ok(await gateway.call(id, "scriptSettings", args));
  });
  app.post("/internal/servers/:id/pause", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(pauseBodySchema, req.body);
    return ok(await gateway.call(id, "pause", args));
  });
  app.get("/internal/servers/:id/ui-modules", async (req) => {
    const { id } = parse(serverParams, req.params);
    return ok(await gateway.call(id, "uiModules"));
  });
  app.put("/internal/servers/:id/ui-modules", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(uiModulesApplyBodySchema, req.body);
    return ok(await gateway.call(id, "uiModulesApply", args));
  });
  app.post("/internal/servers/:id/ui-modules/reset", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(uiModulesResetBodySchema, req.body);
    return ok(await gateway.call(id, "uiModulesReset", args));
  });
  app.post("/internal/servers/:id/maps", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(mapsBodySchema, req.body);
    return ok(await gateway.call(id, "addMaps", args));
  });
  app.post("/internal/servers/:id/maps/remove", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(mapsBodySchema, req.body);
    return ok(await gateway.call(id, "removeMaps", args));
  });
  app.put("/internal/servers/:id/maps/order", async (req) => {
    const { id } = parse(serverParams, req.params);
    const args = parse(mapsBodySchema, req.body);
    return ok(await gateway.call(id, "reorderMaps", args));
  });
  app.put("/internal/servers/:id/players/:login/points", async (req) => {
    const { id, login } = parse(playerParams, req.params);
    const { type, points } = parse(pointsBodySchema, req.body);
    return ok(await gateway.call(id, "playerPoints", { login, type, points }));
  });
  app.put("/internal/servers/:id/teams/:teamId/points", async (req) => {
    const { id, teamId } = parse(teamParams, req.params);
    const { type, points } = parse(pointsBodySchema, req.body);
    return ok(await gateway.call(id, "teamPoints", { teamId, type, points }));
  });
  // Publishes an event for a server through its owning worker (webhooks)
  app.post("/internal/servers/:id/events", async (req) => {
    const { id } = parse(serverParams, req.params);
    const body = parse(panelEventBodySchema, req.body);
    return ok(await gateway.call(id, "emitEvent", body));
  });
  app.post("/internal/webhooks/:webhookId/test", async (req) => {
    const { webhookId } = parse(webhookParams, req.params);
    const { server } = parse(webhookTestBodySchema, req.body ?? {});
    if (!opts.webhooks)
      throw new AppError("BadRequest", "Webhooks are not available here");
    return ok(await opts.webhooks.test(webhookId, server));
  });
  app.post("/internal/server-events", async (req) => {
    await gateway.handleLifecycleEvent(
      parse(serverLifecycleEventSchema, req.body),
    );
    return ok(null);
  });
}
