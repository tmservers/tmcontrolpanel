import {
  controllerPermissions,
  controllerProjectPermissions,
  findControllerLink,
  requireControllerLink,
  runControllerScript,
  withMachine,
} from "@/actions/cloud/server-only/controllers";
import { doServerActionWithAuth } from "@/lib/actions";
import { isCloudProviderKind } from "@/lib/cloud/types";
import {
  isControllerType,
  type ControllerPlugin,
  type ControllerSettings,
  type ControllerSettingsView,
  type ControllerStatus,
  type ControllerTarget,
  type PyplanetAdmin,
  type ServerControllerInfo,
} from "@/lib/controllers/definitions";
import {
  containerEnv,
  parseInspect,
  parseLogs,
  parsePlugins,
  parseResult,
  parseStatus,
  parseTargets,
  settingsFromEnv,
} from "@/lib/controllers/inspect";
import {
  TARGETS_SCRIPT,
  evoscReadSettingsScript,
  logsScript,
  pyplanetReadAdminsScript,
  readPluginsScript,
  splitSections,
  statusScript,
} from "@/lib/controllers/scripts";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import { hasPermissionSync } from "@/lib/utils";
import { ServerError, type ServerResponse } from "@/types/responses";
import "server-only";
import { assertCloudServerId } from "./cloud/servers";

const MAX_LOG_LINES = 5000;

export async function getServerController(
  serverId: string,
): Promise<ServerResponse<ServerControllerInfo>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    controllerPermissions(serverId),
    async (session) => {
      const db = getClient();
      const server = await db.servers.findFirst({
        where: { id: serverId, deletedAt: null },
        select: {
          host: true,
          port: true,
          watchdog: { select: { hetznerProjectId: true, cloudServerId: true } },
          serverPlugins: {
            where: { enabled: true, plugin: { deletedAt: null } },
            select: { plugin: { select: { name: true, displayName: true } } },
          },
        },
      });
      if (!server) throw new ServerError("Server not found", "NotFound");

      const [link, rows] = await Promise.all([
        findControllerLink(serverId),
        db.cloudProjects.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true, provider: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ]);
      const projects = rows
        .filter((project) =>
          hasPermissionSync(session, controllerProjectPermissions(project.id)),
        )
        .map(({ id, name, provider }) => ({
          id,
          name,
          provider: isCloudProviderKind(provider) ? provider : "hetzner",
        }));

      // The watchdog may already know the machine; own VPS machines store their address
      const allowed = projects.map((project) => project.id);
      const { watchdog } = server;
      let suggestion: ServerControllerInfo["suggestion"] = null;
      if (
        watchdog?.hetznerProjectId &&
        watchdog.cloudServerId &&
        allowed.includes(watchdog.hetznerProjectId)
      ) {
        suggestion = {
          projectId: watchdog.hetznerProjectId,
          machineId: watchdog.cloudServerId,
        };
      } else if (!link && allowed.length) {
        const machine = await db.cloudServers.findFirst({
          where: {
            host: server.host,
            projectId: { in: allowed },
            deletedAt: null,
          },
          select: { projectId: true, externalId: true },
        });
        if (machine)
          suggestion = {
            projectId: machine.projectId,
            machineId: machine.externalId,
          };
      }

      const project = projects.find((p) => p.id === link?.projectId);
      return {
        link:
          link && isControllerType(link.type)
            ? {
                type: link.type,
                projectId: link.projectId,
                projectName: project?.name ?? "Cloud project (no access)",
                machineId: link.cloudServerId,
                container: link.container,
                canManage: !!project,
              }
            : null,
        host: server.host,
        port: server.port,
        suggestion,
        projects,
        panelPlugins: server.serverPlugins
          .map(({ plugin }) => plugin.displayName ?? plugin.name)
          .sort((a, b) => a.localeCompare(b)),
      };
    },
  );
}

export async function getServerControllerStatus(
  serverId: string,
): Promise<ServerResponse<ControllerStatus>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(controllerPermissions(serverId), async () => {
    const link = await requireControllerLink(serverId);
    return withMachine(link.projectId, link.cloudServerId, async (conn) =>
      parseStatus(
        await runControllerScript(
          conn,
          statusScript(link.container, link.type),
        ),
        link.type,
      ),
    );
  });
}

export async function getServerControllerLogs(
  serverId: string,
  lines: number,
): Promise<ServerResponse<string>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(controllerPermissions(serverId), async () => {
    if (!Number.isInteger(lines) || lines < 1 || lines > MAX_LOG_LINES) {
      throw new ServerError("Invalid number of log lines", "ValidationError");
    }
    const link = await requireControllerLink(serverId);
    return withMachine(link.projectId, link.cloudServerId, async (conn) =>
      parseLogs(
        await runControllerScript(conn, logsScript(link.container, lines)),
      ),
    );
  });
}

export async function getServerControllerSettings(
  serverId: string,
): Promise<ServerResponse<ControllerSettingsView>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(controllerPermissions(serverId), async () => {
    const link = await requireControllerLink(serverId);
    const { type, container } = link;
    return withMachine(link.projectId, link.cloudServerId, async (conn) => {
      if (type === "evosc") {
        const output = await runControllerScript(
          conn,
          evoscReadSettingsScript(container),
        );
        const stored =
          parseResult<
            Omit<Extract<ControllerSettings, { type: "evosc" }>, "type">
          >(output);
        return {
          settings: { type, ...stored },
          hasSecret: false,
        };
      }
      if (type === "pyplanet") {
        const output = await runControllerScript(
          conn,
          pyplanetReadAdminsScript(container),
        );
        const { admins, names, owners } = parseResult<{
          admins: PyplanetAdmin[];
          names: Record<string, string>;
          owners: string[];
        }>(output);
        const live = splitSections(output).live?.trim() === "1";
        return {
          settings: { type, admins },
          hasSecret: false,
          pyplanet: { names, owners, live },
        };
      }
      const output = await runControllerScript(
        conn,
        statusScript(container, type),
      );
      const sections = splitSections(output);
      if ("missing" in sections) {
        throw new ServerError("The container is gone", "ControllerMissing");
      }
      return settingsFromEnv(
        type,
        containerEnv(parseInspect(sections.inspect)),
      );
    });
  });
}

export async function getServerControllerPlugins(
  serverId: string,
): Promise<ServerResponse<ControllerPlugin[]>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(controllerPermissions(serverId), async () => {
    const link = await requireControllerLink(serverId);
    return withMachine(link.projectId, link.cloudServerId, async (conn) =>
      parsePlugins(
        await runControllerScript(
          conn,
          readPluginsScript(link.container, link.type),
        ),
        link.type,
      ),
    );
  });
}

export async function getControllerTargets(
  serverId: string,
  projectId: string,
  machineId: string,
): Promise<ServerResponse<ControllerTarget[]>> {
  assertResourceId(serverId);
  assertResourceId(projectId);
  assertCloudServerId(machineId);
  return doServerActionWithAuth(
    controllerPermissions(serverId),
    async (session) => {
      if (!hasPermissionSync(session, controllerProjectPermissions(projectId)))
        throw new ServerError(
          "You need admin rights on the cloud project",
          "Unauthorized",
        );
      return withMachine(projectId, machineId, async (conn) =>
        parseTargets(await runControllerScript(conn, TARGETS_SCRIPT)),
      );
    },
  );
}
