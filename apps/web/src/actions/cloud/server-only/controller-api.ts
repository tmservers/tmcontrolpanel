import { logAudit } from "@/actions/database/server-only/audit-logs";
import { type Actor, requirePermission } from "@/lib/actor";
import {
  type ControllerPowerAction,
  type ControllerStatus,
  CONTROLLERS,
} from "@/lib/controllers/definitions";
import {
  containerEnv,
  parseInspect,
  parseLogs,
  parseStatus,
  secretValues,
} from "@/lib/controllers/inspect";
import {
  logsScript,
  powerScript,
  splitSections,
  statusScript,
  updateScript,
} from "@/lib/controllers/scripts";
import { gbxService } from "@/lib/gbx-service";
import { logger } from "@/lib/logger";
import { assertResourceId } from "@/lib/resource-id";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import {
  CONTROLLER_LOG_MAX_CHARS,
  CONTROLLER_LOG_MAX_LINES,
} from "@tmcontrolpanel/shared/public-api";
import "server-only";
import {
  controllerPermissions,
  requireControllerLink,
  runControllerScript,
  withMachine,
} from "./controllers";

// Public API variants of the controller actions. They run the same scripts, but check an
// Actor instead of a session and never return anything about the machine or its credentials.

async function onLinkedMachine<T>(
  actor: Actor,
  serverId: string,
  run: (
    conn: Parameters<Parameters<typeof withMachine>[2]>[0],
    link: Awaited<ReturnType<typeof requireControllerLink>>,
  ) => Promise<T>,
): Promise<T> {
  assertResourceId(serverId);
  requirePermission(actor, controllerPermissions(serverId));
  const link = await requireControllerLink(serverId);
  return withMachine(link.projectId, link.cloudServerId, (conn) =>
    run(conn, link),
  );
}

export async function getControllerAs(
  actor: Actor,
  serverId: string,
): Promise<ControllerStatus> {
  return onLinkedMachine(actor, serverId, async (conn, link) =>
    parseStatus(
      await runControllerScript(conn, statusScript(link.container, link.type)),
      link.type,
    ),
  );
}

export async function getControllerLogsAs(
  actor: Actor,
  serverId: string,
  lines: number,
): Promise<{ lines: number; truncated: boolean; log: string }> {
  if (
    !Number.isInteger(lines) ||
    lines < 1 ||
    lines > CONTROLLER_LOG_MAX_LINES
  ) {
    throw new ServerError("Invalid number of log lines", "ValidationError");
  }
  const log = await onLinkedMachine(actor, serverId, async (conn, link) =>
    // parseLogs masks the container's secrets
    parseLogs(
      await runControllerScript(conn, logsScript(link.container, lines)),
    ),
  );
  const truncated = log.length > CONTROLLER_LOG_MAX_CHARS;
  const text = (truncated ? log.slice(-CONTROLLER_LOG_MAX_CHARS) : log)
    .replace(/\n+$/, "")
    // The cut may start in the middle of a line
    .replace(truncated ? /^[^\n]*\n/ : /^$/, "");
  return {
    lines: text ? text.split("\n").length : 0,
    truncated,
    log: text,
  };
}

// Records the outcome, failures included, with the key that made the call
async function audited<T>(
  actor: Actor,
  serverId: string,
  action: string,
  run: () => Promise<T>,
): Promise<T> {
  let result: T;
  try {
    result = await run();
  } catch (error) {
    // Unauthorized callers never reached the server, so there is nothing to record
    if (!(error instanceof ServerError && error.name === "Unauthorized")) {
      await logAudit(
        actor.userId,
        serverId,
        `server.controller.${action}`,
        undefined,
        getErrorMessage(error),
      );
    }
    throw error;
  }
  await logAudit(actor.userId, serverId, `server.controller.${action}`);
  return result;
}

// The game keeps a stopped controller's windows; a failure here is only logged
async function clearControllerUi(serverId: string) {
  try {
    await gbxService.clearControllerUi(serverId);
  } catch (error) {
    logger.warn(
      { meta: { module: "controllers", serverId }, error },
      "Could not clear the controller's windows in game",
    );
  }
}

export async function controllerPowerAs(
  actor: Actor,
  serverId: string,
  action: ControllerPowerAction,
): Promise<{ action: ControllerPowerAction }> {
  if (!["start", "stop", "restart"].includes(action)) {
    throw new ServerError("Invalid action", "ValidationError");
  }
  return audited(actor, serverId, action, () =>
    onLinkedMachine(actor, serverId, async (conn, link) => {
      await runControllerScript(
        conn,
        powerScript(link.container, link.type, action),
      );
      if (action !== "start") await clearControllerUi(serverId);
      return { action };
    }),
  );
}

export async function updateControllerAs(
  actor: Actor,
  serverId: string,
): Promise<{ from: string | null; to: string | null }> {
  return audited(actor, serverId, "update", () =>
    onLinkedMachine(actor, serverId, async (conn, link) => {
      const output = await runControllerScript(
        conn,
        statusScript(link.container, link.type),
      );
      const status = parseStatus(output, link.type);
      if (status.state === "missing") {
        throw new ServerError(
          "The controller's container is gone from the machine",
          "ControllerMissing",
        );
      }
      if (!status.capabilities.update) {
        throw new ServerError(
          `The panel can't do this for this ${CONTROLLERS[link.type].label} installation`,
          "ControllerUnsupported",
        );
      }
      const secrets = secretValues(
        containerEnv(parseInspect(splitSections(output).inspect)),
      );
      const sections = splitSections(
        await runControllerScript(
          conn,
          updateScript(link.container, link.type),
          secrets,
        ),
      );
      return {
        from: sections.from?.trim() || null,
        to: sections.to?.trim() || null,
      };
    }),
  );
}
