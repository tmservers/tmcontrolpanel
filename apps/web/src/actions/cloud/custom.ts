"use server";
import {
  RegisterMachineSchema,
  type RegisterMachineSchemaType,
} from "@/forms/admin/cloud/setup-steps/custom/register-machine-schema";
import {
  TMServerSchema,
  type TMServerSchemaType,
} from "@/forms/admin/cloud/setup-steps/tm-server/tm-server-schema";
import { doServerActionWithAuth } from "@/lib/actions";
import { parseInput } from "@/lib/admin-inputs";
import { encryptPrivateKey } from "@/lib/cloud/machine-ssh";
import {
  PREFLIGHT_SCRIPT,
  parseFreeSlots,
  parsePreflight,
  preflightPassed,
  type PreflightCheck,
} from "@/lib/cloud/preflight";
import {
  PROVISION_STATE_SCRIPT,
  isPrivateIpv4,
  parseProvisionState,
  startProvisioningScript,
} from "@/lib/cloud/ssh-provisioning";
import {
  dediCredentials,
  generateStackCredentials,
  listStacks,
  localControllerDatabase,
  stackPorts,
  stackTags,
} from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { assertProvisioningChoices } from "@/lib/handlebars";
import { controllerForProvisioning } from "@/lib/hetzner-controller";
import { dediTemplate } from "@/lib/provisioning-templates";
import { assertResourceId } from "@/lib/resource-id";
import { requireServerCredentialsKey } from "@/lib/server-credentials";
import {
  connectToSSHServer,
  executeSSHScript,
  generateSSHKeyPair,
  installKeyScript,
  runSSHScript,
} from "@/lib/ssh";
import { getErrorMessage } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import dns from "dns/promises";
import net from "net";
import { logAudit } from "../database/server-only/audit-logs";
import {
  connectToCloudMachine,
  getCloudMachine,
  getProvisioningProvider,
} from "./server-only/machines";
import { assertReachableFromEveryNode } from "./server-only/node-local-host";
import {
  authorizePanelTarget,
  savePanelServer,
} from "./server-only/panel-target";

export type RegisteredMachine = {
  id: string;
  publicKey: string;
  // True when a root password was given and the key is already installed
  keyInstalled: boolean;
};

export type CustomProvisionResult = {
  panelServerId?: string;
  panelServerError?: string;
};

const CREATE_ROLES = (projectId: string) => [
  "hetzner:servers:create",
  `hetzner:${projectId}:admin`,
];

async function getCustomMachine(
  projectId: string,
  serverId: string,
): Promise<CloudServer> {
  const provider = await getProvisioningProvider(projectId);
  if (provider.kind !== "custom") {
    throw new ServerError(
      "Only own VPS projects register machines",
      "CloudProviderMismatch",
    );
  }
  return getCloudMachine(provider, serverId);
}

export async function registerCustomMachine(
  projectId: string,
  data: RegisterMachineSchemaType,
): Promise<ServerResponse<RegisteredMachine>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(CREATE_ROLES(projectId), async (session) => {
    const input = parseInput(RegisterMachineSchema, data);
    const provider = await getProvisioningProvider(projectId);
    if (provider.kind !== "custom") {
      throw new ServerError(
        "Only own VPS projects register machines",
        "CloudProviderMismatch",
      );
    }
    await assertReachableFromEveryNode(input.host);
    const audit = (error?: string) =>
      logAudit(
        session.user.id,
        projectId,
        "cloud.server.register",
        {
          id: input.name,
          host: input.host,
          sshPort: input.sshPort,
          withPassword: !!input.rootPassword,
        },
        error,
      );

    const db = getClient();
    const existing = await db.cloudServers.findUnique({
      where: { projectId_externalId: { projectId, externalId: input.name } },
      select: { id: true },
    });
    if (existing) {
      throw new ServerError(
        "A server with this name already exists in this project",
        "CloudServerNameTaken",
      );
    }

    const keys = generateSSHKeyPair();
    const record = await db.cloudServers.create({
      data: {
        projectId,
        provider: "custom",
        externalId: input.name,
        host: input.host,
        sshPort: input.sshPort,
        tags: {},
        publicKey: keys.publicKey,
        privateKey: encryptPrivateKey(keys.privateKey),
        hostKeyFingerprint: input.hostKeyFingerprint || null,
      },
    });

    if (input.rootPassword) {
      try {
        const conn = await connectToSSHServer(
          input.host,
          input.sshPort,
          "root",
          { password: input.rootPassword },
          {
            cloudServerId: record.id,
            hostKeyFingerprint: input.hostKeyFingerprint || null,
          },
        );
        try {
          await executeSSHScript(conn, installKeyScript(keys.publicKey));
        } finally {
          conn.end();
        }
      } catch (error) {
        // Nothing usable was registered; let the user retry with the same name
        await db.cloudServers.deleteMany({ where: { id: record.id } });
        await audit(getErrorMessage(error).slice(-100));
        throw new ServerError(
          `Could not install the SSH key: ${getErrorMessage(error)}`,
          "SSHKeyInstallFailed",
        );
      }
    }

    await audit();
    return {
      id: input.name,
      publicKey: keys.publicKey,
      keyInstalled: !!input.rootPassword,
    };
  });
}

type Preflight = { checks: PreflightCheck[]; freeSlots: number[] };

async function preflight(
  projectId: string,
  server: CloudServer,
): Promise<Preflight> {
  let conn;
  try {
    conn = await connectToCloudMachine(projectId, server);
  } catch (error) {
    const detail = getErrorMessage(error);
    return {
      checks: [{ id: "ssh", label: "SSH access", status: "fail", detail }],
      freeSlots: [],
    };
  }
  try {
    const { output } = await runSSHScript(conn, PREFLIGHT_SCRIPT);
    return {
      checks: [
        { id: "ssh", label: "SSH access", status: "ok", detail: "Connected" },
        ...parsePreflight(output),
      ],
      freeSlots: parseFreeSlots(output),
    };
  } finally {
    conn.end();
  }
}

export async function runCustomPreflight(
  projectId: string,
  serverId: string,
): Promise<ServerResponse<PreflightCheck[]>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(CREATE_ROLES(projectId), async () => {
    const server = await getCustomMachine(projectId, serverId);
    return (await preflight(projectId, server)).checks;
  });
}

// The address Trackmania advertises to players. A private one (the Docker gateway when the
// panel runs on the same machine) would be unreachable, so the setup script detects it instead.
async function advertisedIp(host: string): Promise<string | undefined> {
  let ip = host;
  if (!net.isIPv4(host)) {
    try {
      ip = (await dns.lookup(host, { family: 4 })).address;
    } catch {
      throw new ServerError(
        `Could not resolve ${host} to an IPv4 address`,
        "CloudHostUnresolved",
      );
    }
  }
  return isPrivateIpv4(ip) ? undefined : ip;
}

export async function provisionCustomMachine(
  projectId: string,
  serverId: string,
  data: TMServerSchemaType,
): Promise<ServerResponse<CustomProvisionResult>> {
  assertResourceId(projectId);
  assertCloudServerId(serverId);
  return doServerActionWithAuth(CREATE_ROLES(projectId), async (session) => {
    requireServerCredentialsKey();
    const input = parseInput(TMServerSchema, data);
    await authorizePanelTarget(session, input);
    const controller = controllerForProvisioning(input.serverController);
    assertProvisioningChoices("mysql", controller?.type);

    const audit = (error?: string) =>
      logAudit(
        session.user.id,
        projectId,
        "cloud.server.provision",
        {
          id: serverId,
          dediLogin: input.dediLogin,
          controller: controller?.type,
        },
        error,
      );

    const provider = await getProvisioningProvider(projectId);
    const server = await getCustomMachine(projectId, serverId);
    const conn = await connectToCloudMachine(projectId, server);
    try {
      // A failed run may be retried; a running or finished one may not
      const { output } = await runSSHScript(conn, PROVISION_STATE_SCRIPT);
      const state = parseProvisionState(output).state;
      if (state === "running") {
        throw new ServerError(
          "Setup is already running on this machine",
          "CloudProvisioningRunning",
        );
      }
      const hasStacks = listStacks(server.name, server.tags).length > 0;
      if (state === "succeeded" || (hasStacks && state !== "failed")) {
        throw new ServerError(
          "This machine is already set up; add more Trackmania servers instead",
          "CloudAlreadyProvisioned",
        );
      }

      const { checks, freeSlots } = await preflight(projectId, server);
      const failed = checks.filter((c) => c.status === "fail");
      if (!preflightPassed(checks)) {
        throw new ServerError(
          `Preflight failed: ${failed.map((c) => `${c.label}: ${c.detail}`).join("; ")}`,
          "CloudPreflightFailed",
        );
      }

      // Something else (like the panel's own dedicated server) may hold slot 0's ports
      const n = freeSlots[0];
      if (n === undefined) {
        throw new ServerError(
          "No free Trackmania ports on this machine",
          "CloudNoFreeSlot",
        );
      }
      const publicIp = await advertisedIp(server.ipv4 ?? "");
      const credentials = generateStackCredentials();
      const ports = stackPorts(n);
      const script = dediTemplate({
        ...dediCredentials(input),
        ...credentials,
        ...ports,
        stack_name: `stack-${n}`,
        server_controller: controller,
        db: controller ? localControllerDatabase() : undefined,
        public_ip: publicIp,
      });

      // Tags first: the stack's passwords must be stored before anything runs
      await provider.setTags(server.id, {
        type: "dedi",
        ...stackTags(n, credentials, controller?.type),
      });
      await executeSSHScript(conn, startProvisioningScript(script));
      await audit();

      return savePanelServer(
        session,
        input,
        {
          id: server.id,
          projectId,
          name: n === 0 ? server.name : `${server.name} ${n + 1}`,
          ip: server.ipv4 ?? undefined,
          port: ports.xmlrpc_port,
          fm_port: ports.fm_port,
          password: credentials.superadmin_password,
          filemanagerPassword: credentials.filemanager_password,
        },
        { serverNumber: n, type: controller?.type },
      );
    } catch (error) {
      await audit(getErrorMessage(error).slice(-100));
      throw error;
    } finally {
      conn.end();
    }
  });
}
