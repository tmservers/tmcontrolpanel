import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, serverParams } from "./schemas";

// Server controller (PyPlanet, EvoSC, MiniControl, ManiaControl) endpoints (#409)

export const CONTROLLER_LOG_DEFAULT_LINES = 200;
export const CONTROLLER_LOG_MAX_LINES = 1000;
// Characters kept of the newest end of the log; lines can be long
export const CONTROLLER_LOG_MAX_CHARS = 200_000;

export const ControllerSchema = z
  .object({
    type: z.enum(["evosc", "maniacontrol", "minicontrol", "pyplanet"]),
    state: z.enum(["running", "starting", "stopped", "crashed", "missing"]),
    version: z.string().nullable().meta({
      description: "The controller's own version; null when it can't be read",
    }),
    image: z.string().nullable(),
    startedAt: z.iso.datetime().nullable(),
    finishedAt: z.iso.datetime().nullable(),
    exitCode: z.int().nullable(),
    restarts: z.int(),
    canUpdate: z.boolean().meta({
      description:
        "Whether the panel can update this installation. The panel does not check whether a newer version exists; updating pulls the latest image.",
    }),
  })
  .meta({ id: "ServerController" });

export const ControllerLogsSchema = z
  .object({
    lines: z.int().meta({ description: "Number of lines in log" }),
    truncated: z.boolean().meta({
      description:
        "Whether the oldest part was cut to stay within the size cap",
    }),
    log: z.string().meta({
      description: "Newest lines last, with secrets of the container masked",
    }),
  })
  .meta({ id: "ServerControllerLogs" });

const powerResult = z.object({
  action: z.enum(["start", "stop", "restart"]),
});

const power = (action: "start" | "stop" | "restart", summary: string) =>
  defineEndpoint({
    id: `${action}Controller` as const,
    method: "post",
    path: `/servers/{serverId}/controller/${action}` as const,
    scope: "controllers:write",
    tag: "Controller",
    summary,
    description:
      "Runs on the controller's machine over SSH and is recorded in the audit log. Needs a linked controller.",
    params: serverParams,
    status: 200,
    response: dataOf(powerResult),
  });

export const getController = defineEndpoint({
  id: "getController",
  method: "get",
  path: "/servers/{serverId}/controller",
  scope: "controllers:read",
  tag: "Controller",
  summary: "Get the server's linked controller and its container state",
  description:
    "Answers 404 when no controller is linked. Needs admin rights on the server.",
  params: serverParams,
  status: 200,
  response: dataOf(ControllerSchema),
});

export const startController = power("start", "Start the controller");
export const stopController = power("stop", "Stop the controller");
export const restartController = power("restart", "Restart the controller");

export const updateController = defineEndpoint({
  id: "updateController",
  method: "post",
  path: "/servers/{serverId}/controller/update",
  scope: "controllers:write",
  tag: "Controller",
  summary: "Update the controller to the latest image",
  description:
    "Pulls the image and recreates the container; settings and data are kept. Answers 409 for installations the panel can't update.",
  params: serverParams,
  status: 200,
  response: dataOf(
    z.object({
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
});

export const getControllerLogs = defineEndpoint({
  id: "getControllerLogs",
  method: "get",
  path: "/servers/{serverId}/controller/logs",
  scope: "controllers:read",
  tag: "Controller",
  summary: "Read the newest controller log lines",
  description: `Secrets from the container's environment are masked. Capped at ${CONTROLLER_LOG_MAX_LINES} lines and ${CONTROLLER_LOG_MAX_CHARS} characters.`,
  params: serverParams,
  query: z.object({
    lines: z.coerce
      .number()
      .int()
      .min(1)
      .max(CONTROLLER_LOG_MAX_LINES)
      .default(CONTROLLER_LOG_DEFAULT_LINES),
  }),
  status: 200,
  response: dataOf(ControllerLogsSchema),
});

export const controllerEndpoints = [
  getController,
  getControllerLogs,
  startController,
  stopController,
  restartController,
  updateController,
] as const;

export type ApiController = z.input<typeof ControllerSchema>;
