import type { CloudProviderKind } from "@/lib/cloud/types";
import { z } from "zod";

// Shared by the server and the browser; nothing here may hold a secret

export const CONTROLLER_TYPES = [
  "evosc",
  "maniacontrol",
  "minicontrol",
  "pyplanet",
] as const;

export type ControllerType = (typeof CONTROLLER_TYPES)[number];

export const isControllerType = (value: unknown): value is ControllerType =>
  CONTROLLER_TYPES.includes(value as ControllerType);

export const CONTROLLERS: Record<
  ControllerType,
  {
    label: string;
    // What the controller calls its plugins
    pluginsName: string;
    adminsDescription: string;
  }
> = {
  evosc: {
    label: "EvoSC",
    pluginsName: "Modules",
    adminsDescription: "Logins in EvoSC's Masteradmin group.",
  },
  maniacontrol: {
    label: "ManiaControl",
    pluginsName: "Plugins",
    adminsDescription:
      "Logins with master admin rights. Admins added in game are not listed.",
  },
  minicontrol: {
    label: "MiniControl",
    pluginsName: "Plugins",
    adminsDescription:
      "Logins with master admin rights. Admins added in game are not listed.",
  },
  pyplanet: {
    label: "PyPlanet",
    pluginsName: "Apps",
    adminsDescription:
      "Everyone with rights in PyPlanet, including admins added in game. Master admins have every permission.",
  },
};

// Some controllers pass admins through a shell, so only characters of real logins are allowed
const login = z
  .string()
  .trim()
  .min(1, "Choose a user or remove this row")
  .regex(/^[A-Za-z0-9_.-]{1,64}$/, "Enter a valid login");
const admins = z.array(login).max(100);
export const adminLoginsSchema = admins;

// PyPlanet's own player levels; 0 is a normal player
export const PYPLANET_LEVELS = [
  { level: 1, label: "Operator" },
  { level: 2, label: "Admin" },
  { level: 3, label: "Master admin" },
] as const;
export const PYPLANET_MASTER = 3;

const pyplanetAdmins = z
  .array(
    z
      .object({ login, level: z.number().int().min(1).max(PYPLANET_MASTER) })
      .strict(),
  )
  .max(100)
  .superRefine((list, ctx) =>
    list.forEach((admin, index) => {
      if (list.findIndex((other) => other.login === admin.login) < index)
        ctx.addIssue({
          code: "custom",
          message: "This login is already listed",
          path: [index, "login"],
        });
    }),
  );
export type PyplanetAdmin = z.infer<typeof pyplanetAdmins>[number];

// Owners from PyPlanet's setup that stay master admin. Dropping one needs a restart, because
// PyPlanet promotes its owners again on every join.
export const keptOwners = (owners: string[], admins: PyplanetAdmin[]) =>
  owners.filter((owner) =>
    admins.some((a) => a.login === owner && a.level === PYPLANET_MASTER),
  );
const singleLine = /^[^\r\n\0]*$/;
const credential = z
  .string()
  .trim()
  .max(255)
  .regex(/^[\x21-\x7e]*$/, "Can't contain spaces or special characters");

export const controllerSettingsSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("evosc"),
      admins,
      // Maps played before the same map can be queued again
      mapCooldown: z.number().int().min(0).max(1000),
      // Minutes before an idle player is moved to spectators; 0 would move everyone at once
      afkTimeout: z.number().int().min(1).max(1440),
      announceJoins: z.boolean(),
      announceLeaves: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("maniacontrol"), admins }).strict(),
  z
    .object({
      type: z.literal("minicontrol"),
      admins,
      contactInfo: z
        .string()
        .trim()
        .min(1, "Contact info is required")
        .max(255)
        .regex(singleLine, "Must be a single line"),
      identifier: credential,
      // Empty keeps the stored secret
      secret: credential,
    })
    .strict(),
  z.object({ type: z.literal("pyplanet"), admins: pyplanetAdmins }).strict(),
]);

export type ControllerSettings = z.infer<typeof controllerSettingsSchema>;

export const controllerPluginIdsSchema = z
  .array(z.string().regex(/^[A-Za-z0-9_./\\-]{1,200}$/, "Invalid plugin"))
  .max(500);

// Docker's own container name rule
export const containerNameSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/, "Invalid container name");

export type ControllerPowerAction = "start" | "stop" | "restart";

export type ControllerState =
  | "running"
  | "starting"
  | "stopped"
  | "crashed"
  | "missing";

export interface ControllerCapabilities {
  settings: boolean;
  plugins: boolean;
  update: boolean;
  // Switch to another controller or remove it; only for stacks the panel set up
  manage: boolean;
}

export interface ControllerStatus {
  type: ControllerType;
  state: ControllerState;
  version: string | null;
  image: string | null;
  // ISO timestamps
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  restarts: number;
  capabilities: ControllerCapabilities;
}

// Cloud project the user may pick a machine from
export interface ControllerProject {
  id: string;
  name: string;
  provider: CloudProviderKind;
}

export interface ControllerLink {
  type: ControllerType;
  // Null when the controller runs on the server's own machine, outside a cloud project
  projectId: string | null;
  projectName: string | null;
  // Null together with projectId
  machineId: string | null;
  container: string;
  // True when the user has the cloud project rights to switch or remove the controller
  canManage: boolean;
}

// A machine outside a cloud project that the panel reaches with its own SSH key
export interface ControllerMachine {
  host: string;
  sshPort: number;
  username: string;
  // To add to the user's authorized_keys
  publicKey: string;
}

// Where to look for controllers: a cloud machine, or the server's own machine
export type ControllerMachineRef = {
  projectId: string;
  machineId: string;
} | null;

export interface ServerControllerInfo {
  link: ControllerLink | null;
  // Address of the server, to preselect the machine with the same IP
  host: string;
  port: number;
  // Machine that other settings of this server already point at
  suggestion: { projectId: string; machineId: string } | null;
  projects: ControllerProject[];
  machine: ControllerMachine | null;
  // Enabled panel plugins that run next to the controller
  panelPlugins: string[];
}

export interface ControllerSettingsView {
  settings: ControllerSettings;
  // MiniControl only: whether a secret is stored; its value never leaves the server
  hasSecret: boolean;
  pyplanet?: {
    // Nicknames by login
    names: Record<string, string>;
    owners: string[];
    // True when admins can be changed without a restart
    live: boolean;
  };
}

export interface ControllerPlugin {
  // What the controller itself uses to identify it
  id: string;
  name: string;
  enabled: boolean;
  // Ids of plugins that must be on as well
  requires?: string[];
}

// One Trackmania server or stand-alone controller found on a machine
export interface ControllerTarget {
  // Docker Compose project, e.g. stack-0
  stack: string | null;
  // Set when a controller runs there
  controller: {
    type: ControllerType;
    container: string;
    running: boolean;
  } | null;
  // Set when the panel can install a controller next to this server
  serverNumber: number | null;
  // Published XML-RPC port of the dedicated server, to recognise this server
  xmlrpcPort: number | null;
}
