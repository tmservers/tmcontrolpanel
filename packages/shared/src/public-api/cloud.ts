import { z } from "zod/v4";
import { defineEndpoint } from "./endpoint";
import { dataOf, resourceId } from "./schemas";

// Cloud projects and machines (#408). Personal tokens only: server and group keys have no cloud access.

const providerKind = z.enum(["hetzner", "lightsail", "ec2", "custom"]);

// Provider machine ids: Hetzner numbers, Lightsail and EC2 names, own-VPS machine names
export const machineId = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/)
  .meta({ description: "Machine ID", example: "12345678" });

const projectParams = z.object({ projectId: resourceId });
const machineParams = projectParams.extend({ machineId });

export const CloudProjectSchema = z
  .object({
    id: resourceId,
    name: z.string(),
    provider: providerKind,
    region: z.string().nullable(),
    role: z.enum(["Admin", "Moderator"]).nullable().meta({
      description:
        "Your role in the project; null when access comes from a panel-wide permission",
    }),
  })
  .meta({ id: "CloudProject" });

export const CloudMachineSchema = z
  .object({
    id: machineId,
    name: z.string(),
    provider: providerKind,
    status: z.enum([
      "creating",
      "starting",
      "running",
      "stopping",
      "off",
      "rebuilding",
      "deleting",
      "unknown",
    ]),
    plan: z.string().meta({ example: "cx22" }),
    region: z.string(),
    publicIp: z.string().nullable(),
    createdAt: z.string(),
    servers: z.array(z.object({ id: resourceId, name: z.string() })).meta({
      description: "Panel servers on this machine that your token can reach",
    }),
    monthlyCost: z
      .object({ amount: z.number(), currency: z.enum(["EUR", "USD"]) })
      .nullable()
      .meta({ description: "List price estimate; null when unknown" }),
    capabilities: z.object({
      power: z.boolean().meta({ description: "Start and stop are supported" }),
      metrics: z.boolean(),
    }),
  })
  .meta({ id: "CloudMachine" });

const MetricPointSchema = z.object({
  timestamp: z.string(),
  value: z.number(),
});

export const CloudMetricsSchema = z
  .object({
    cpuPercent: z.array(MetricPointSchema),
    networkInBytes: z.array(MetricPointSchema),
    networkOutBytes: z.array(MetricPointSchema),
  })
  .meta({ id: "CloudMetrics" });

export const CloudPowerResultSchema = z
  .object({
    machineId,
    action: z.enum(["start", "stop", "reboot"]),
  })
  .meta({ id: "CloudPowerResult" });

export const listCloudProjects = defineEndpoint({
  id: "listCloudProjects",
  method: "get",
  path: "/cloud/projects",
  scope: "cloud:read",
  tag: "Cloud",
  summary: "List your cloud projects",
  description:
    "Cloud projects whose machines you may view, with provider and your role. Personal tokens only.",
  query: z.object({
    q: z.string().trim().max(100).optional().meta({
      description: "Filter by project name",
    }),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
  status: 200,
  response: dataOf(z.array(CloudProjectSchema)),
});

export const listCloudMachines = defineEndpoint({
  id: "listCloudMachines",
  method: "get",
  path: "/cloud/projects/{projectId}/machines",
  scope: "cloud:read",
  tag: "Cloud",
  summary: "List a project's machines",
  description:
    "Queries the provider live. Credentials, SSH keys and provider labels are never returned.",
  params: projectParams,
  status: 200,
  response: dataOf(z.array(CloudMachineSchema)),
});

export const getCloudMachine = defineEndpoint({
  id: "getCloudMachine",
  method: "get",
  path: "/cloud/projects/{projectId}/machines/{machineId}",
  scope: "cloud:read",
  tag: "Cloud",
  summary: "Get a machine",
  params: machineParams,
  status: 200,
  response: dataOf(CloudMachineSchema),
});

export const getCloudMachineMetrics = defineEndpoint({
  id: "getCloudMachineMetrics",
  method: "get",
  path: "/cloud/projects/{projectId}/machines/{machineId}/metrics",
  scope: "cloud:read",
  tag: "Cloud",
  summary: "Get a machine's CPU and network metrics",
  description:
    "Only for providers that report metrics. The range defaults to the last hour and spans at most 31 days.",
  params: machineParams,
  query: z.object({
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  }),
  status: 200,
  response: dataOf(CloudMetricsSchema),
});

export const powerCloudMachine = defineEndpoint({
  id: "powerCloudMachine",
  method: "post",
  path: "/cloud/projects/{projectId}/machines/{machineId}/power",
  scope: "cloud:power",
  tag: "Cloud",
  summary: "Start, stop or reboot a machine",
  description:
    "Needs the project's Admin role or the panel-wide manage permission. Stop and reboot answer 409 ConfirmationRequired while players may be online on the machine, unless confirm is true.",
  params: machineParams,
  body: z.object({
    action: z.enum(["start", "stop", "reboot"]),
    confirm: z.boolean().default(false).meta({
      description: "Accept that connected players are disconnected",
    }),
  }),
  status: 200,
  response: dataOf(CloudPowerResultSchema),
});

export const cloudEndpoints = [
  listCloudProjects,
  listCloudMachines,
  getCloudMachine,
  getCloudMachineMetrics,
  powerCloudMachine,
];

export type ApiCloudProject = z.output<typeof CloudProjectSchema>;
export type ApiCloudMachine = z.output<typeof CloudMachineSchema>;
