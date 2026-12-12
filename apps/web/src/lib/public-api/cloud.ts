import {
  applyCloudPower,
  machineActivity,
  type CloudPowerAction,
} from "@/actions/cloud/server-only/power";
import { actorHasPermission, type Actor } from "@/lib/actor";
import type { ApiKeyPrincipal } from "@/lib/api-keys/authenticate";
import { getCloudProvider } from "@/lib/cloud/registry";
import type {
  CloudProvider,
  CloudServer,
  CloudServerType,
} from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import {
  assertCloudServerId,
  loadCloudServerTypes,
  viewPermissions,
} from "@/services/cloud/servers";
import { ServerError } from "@/types/responses";
import type {
  ApiCloudMachine,
  ApiCloudProject,
} from "@tmcontrolpanel/shared/public-api";
import "server-only";

const MAX_METRICS_RANGE_MS = 31 * 24 * 60 * 60 * 1000;
const POWER_ACTIONS = { start: "on", stop: "off", reboot: "reboot" } as const;

const managePermissions = (projectId: string) => [
  "hetzner:servers:manage",
  `hetzner:${projectId}:admin`,
];

// Cloud access belongs to a person; server and group keys have no cloud projects
export function requireUserToken(principal: ApiKeyPrincipal): void {
  if (principal.target.type !== "user") {
    throw new ServerError(
      "Cloud endpoints need a personal token",
      "Unauthorized",
    );
  }
}

// Same checks as the panel's server actions, against the token's live (restricted) claims
function requireProject(
  actor: Actor,
  projectId: string,
  permissions: string[],
): void {
  assertResourceId(projectId);
  if (!actorHasPermission(actor, permissions, projectId)) {
    throw new ServerError("Unauthorized", "Unauthorized");
  }
}

const projectRole = (actor: Actor, projectId: string) =>
  actor.claims.projects.find((p) => p.id === projectId)?.role ?? null;

export async function listProjects(
  principal: ApiKeyPrincipal,
  query: { q?: string; limit: number },
): Promise<{ data: ApiCloudProject[] }> {
  requireUserToken(principal);
  const { actor } = principal;
  const { claims } = actor;
  const wide =
    claims.admin ||
    claims.permissions.some(
      (p) => p === "hetzner:view" || p === "hetzner:servers:view",
    );
  const memberIds = claims.projects.map((p) => p.id);
  if (!wide && memberIds.length === 0) return { data: [] };

  const rows = await getClient().cloudProjects.findMany({
    where: {
      deletedAt: null,
      ...(!wide && { id: { in: memberIds } }),
      ...(query.q && { name: { contains: query.q } }),
    },
    select: { id: true, name: true, provider: true, region: true },
    orderBy: { name: "asc" },
  });
  const data = rows
    .filter((row) => actorHasPermission(actor, viewPermissions(row.id), row.id))
    .slice(0, query.limit)
    .map(
      (row): ApiCloudProject => ({
        id: row.id,
        name: row.name,
        provider: row.provider as ApiCloudProject["provider"],
        region: row.region ?? null,
        role: projectRole(actor, row.id),
      }),
    );
  return { data };
}

function monthlyCost(
  server: CloudServer,
  types: CloudServerType[],
): ApiCloudMachine["monthlyCost"] {
  const type = types.find(
    (t) => t.id === server.serverType || t.name === server.serverType,
  );
  // AWS machines report an availability zone where prices list the region
  const price = type?.prices.find(
    (p) =>
      server.location === p.location ||
      (!!p.location && server.location.startsWith(p.location)),
  );
  return price ? { amount: price.monthly, currency: price.currency } : null;
}

// Machines are listed with the panel servers on them that the token can reach
async function toMachines(
  principal: ApiKeyPrincipal,
  projectId: string,
  provider: CloudProvider,
  servers: CloudServer[],
): Promise<ApiCloudMachine[]> {
  const ips = servers.flatMap((s) => (s.ipv4 ? [s.ipv4] : []));
  const reachable = new Set(principal.servers.map((s) => s.id));
  const linked = ips.length
    ? await getClient().servers.findMany({
        where: { host: { in: ips }, deletedAt: null },
        select: { id: true, name: true, host: true },
      })
    : [];
  // Prices are a nicety: a failing price list must not hide the machines
  const types = await loadCloudServerTypes(projectId).catch(() => []);

  return servers.map((server) => ({
    id: server.id,
    name: server.name,
    provider: provider.kind,
    status: server.status,
    plan: server.serverType,
    region: server.location,
    publicIp: server.ipv4,
    createdAt: server.createdAt,
    servers: linked
      .filter((s) => s.host === server.ipv4 && reachable.has(s.id))
      .map(({ id, name }) => ({ id, name })),
    monthlyCost: monthlyCost(server, types),
    capabilities: {
      power: provider.capabilities.power,
      metrics: provider.capabilities.metrics,
    },
  }));
}

export async function listMachines(
  principal: ApiKeyPrincipal,
  projectId: string,
) {
  requireUserToken(principal);
  requireProject(principal.actor, projectId, viewPermissions(projectId));
  const provider = await getCloudProvider(projectId);
  const servers = (await provider.listServers()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return { data: await toMachines(principal, projectId, provider, servers) };
}

async function findMachine(
  projectId: string,
  machineId: string,
  provider: CloudProvider,
): Promise<CloudServer> {
  assertCloudServerId(machineId);
  // The project's credentials scope the lookup, so a found machine belongs to it
  const server = await provider.getServer(machineId);
  if (!server) {
    throw new ServerError("Machine not found", "CloudServerNotFound");
  }
  return server;
}

export async function getMachine(
  principal: ApiKeyPrincipal,
  projectId: string,
  machineId: string,
) {
  requireUserToken(principal);
  requireProject(principal.actor, projectId, viewPermissions(projectId));
  const provider = await getCloudProvider(projectId);
  const server = await findMachine(projectId, machineId, provider);
  const [machine] = await toMachines(principal, projectId, provider, [server]);
  return { data: machine };
}

export async function getMachineMetrics(
  principal: ApiKeyPrincipal,
  projectId: string,
  machineId: string,
  query: { from?: string; to?: string },
) {
  requireUserToken(principal);
  requireProject(principal.actor, projectId, viewPermissions(projectId));
  const to = query.to ? new Date(query.to) : new Date();
  const from = query.from
    ? new Date(query.from)
    : new Date(to.getTime() - 60 * 60 * 1000);
  if (from >= to || to.getTime() - from.getTime() > MAX_METRICS_RANGE_MS) {
    throw new ServerError(
      "from must be before to, at most 31 days apart",
      "InvalidRange",
    );
  }
  const provider = await getCloudProvider(projectId);
  if (!provider.capabilities.metrics) {
    throw new ServerError(
      "This provider does not report metrics",
      "CloudCapabilityUnsupported",
    );
  }
  await findMachine(projectId, machineId, provider);
  return { data: await provider.getMetrics(machineId, from, to) };
}

export async function powerMachine(
  principal: ApiKeyPrincipal,
  projectId: string,
  machineId: string,
  body: { action: keyof typeof POWER_ACTIONS; confirm: boolean },
) {
  requireUserToken(principal);
  requireProject(principal.actor, projectId, managePermissions(projectId));
  const provider = await getCloudProvider(projectId);
  const server = await findMachine(projectId, machineId, provider);

  if (body.action !== "reboot" && !provider.capabilities.power) {
    throw new ServerError(
      "This provider cannot start or stop machines; reboot instead",
      "CloudCapabilityUnsupported",
    );
  }
  // An unreachable GBX service counts as busy, so a stop is never confirmed on a guess
  if (body.action !== "start" && !body.confirm) {
    const activity = await machineActivity(server);
    if (activity !== "idle") {
      throw new ServerError(
        activity === "busy"
          ? `Players are online on this machine; repeat with confirm: true to ${body.action} it anyway`
          : `Could not check for players on this machine; repeat with confirm: true to ${body.action} it anyway`,
        "ConfirmationRequired",
      );
    }
  }

  await applyCloudPower(
    principal.actor.userId,
    projectId,
    machineId,
    POWER_ACTIONS[body.action] satisfies CloudPowerAction,
  );
  return { data: { machineId, action: body.action } };
}
