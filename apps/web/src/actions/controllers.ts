"use server";

import { ServerControllerSchema } from "@/forms/admin/cloud/setup-steps/simple/server-controller-schema";
import {
  ConnectMachineSchema,
  type ConnectMachineSchemaType,
} from "@/forms/controllers/connect-machine-schema";
import { doServerActionWithAuth } from "@/lib/actions";
import { parseInput } from "@/lib/admin-inputs";
import { MAX_STACK_NUMBER, localControllerDatabase } from "@/lib/cloud/stacks";
import type { CloudProvider, CloudServer } from "@/lib/cloud/types";
import {
  CONTROLLERS,
  adminLoginsSchema,
  containerNameSchema,
  controllerPluginIdsSchema,
  controllerSettingsSchema,
  keptOwners,
  type ControllerMachineRef,
  type ControllerPowerAction,
  type ControllerSettings,
  type ControllerType,
} from "@/lib/controllers/definitions";
import {
  containerEnv,
  excludedMiniControlPlugins,
  parseInspect,
  parsePlugins,
  parseStatus,
  parseTargets,
  pyplanetOwners,
  secretValues,
} from "@/lib/controllers/inspect";
import { parseStackFacts, planController } from "@/lib/controllers/plan";
import {
  TARGETS_SCRIPT,
  applyPlanScript,
  envScript,
  evoscWriteSettingsScript,
  maniacontrolWriteAdminsScript,
  powerScript,
  pyplanetLiveAdminsScript,
  pyplanetWriteAdminsScript,
  readPluginsScript,
  splitSections,
  stackFactsScript,
  statusScript,
  updateScript,
  writePluginsScript,
} from "@/lib/controllers/scripts";
import { getClient } from "@/lib/dbclient";
import { gbxService, publishServerEvent } from "@/lib/gbx-service";
import {
  WORLD_RECORDS_PLUGIN,
  controllerForProvisioning,
} from "@/lib/hetzner-controller";
import { logger } from "@/lib/logger";
import { assertResourceId } from "@/lib/resource-id";
import {
  encryptServerPassword,
  requireServerCredentialsKey,
} from "@/lib/server-credentials";
import {
  connectToSSHServer,
  executeSSHScript,
  generateSSHKeyPair,
  installKeyScript,
} from "@/lib/ssh";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { assertCloudServerId } from "@/services/cloud/servers";
import { ServerError, type ServerResponse } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import type { Session } from "next-auth";
import type { Client } from "ssh2";
import type { z } from "zod";
import {
  controllerPermissions,
  controllerProjectPermissions,
  findControllerLink,
  pyplanetSettings,
  requireControllerLink,
  runControllerScript,
  stackContainer,
  stackTemplates,
  withLinkedMachine,
  withMachine,
  withServerMachine,
} from "./cloud/server-only/controllers";
import { assertReachableFromEveryNode } from "./cloud/server-only/node-local-host";
import { logAudit } from "./database/server-only/audit-logs";

export interface LinkControllerInput {
  // Null for a controller on the server's own machine
  machine: ControllerMachineRef;
  container: string;
}

export interface InstallControllerInput {
  projectId: string;
  machineId: string;
  serverNumber: number;
  controller: z.infer<typeof ServerControllerSchema>;
}

type Link = Awaited<ReturnType<typeof requireControllerLink>>;

// Checks server admin rights and audits the outcome, including failures. `describe` sets the
// details of the audit entry; they must not contain secrets.
async function audited<T>(
  serverId: string,
  action: string,
  run: (
    session: Session,
    describe: (details: Prisma.InputJsonObject) => void,
  ) => Promise<T>,
): Promise<ServerResponse<T>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    controllerPermissions(serverId),
    async (session) => {
      let details: Prisma.InputJsonObject = {};
      const audit = (error?: string) =>
        logAudit(
          session.user.id,
          serverId,
          `server.controller.${action}`,
          details,
          error,
        );
      let result: T;
      try {
        result = await run(session, (value) => {
          details = value;
        });
      } catch (error) {
        await audit(getErrorMessage(error));
        throw error;
      }
      await audit();
      return result;
    },
  );
}

function assertProjectAccess(session: Session, projectId: string) {
  if (!hasPermissionSync(session, controllerProjectPermissions(projectId))) {
    throw new ServerError(
      "You need admin rights on the cloud project",
      "Unauthorized",
    );
  }
}

async function onLinkedMachine<T>(
  serverId: string,
  run: (conn: Client, link: Link) => Promise<T>,
): Promise<T> {
  const link = await requireControllerLink(serverId);
  return withLinkedMachine(serverId, link, (conn) => run(conn, link));
}

// What the container supports right now, and the environment it runs with
async function inspectController(conn: Client, link: Link) {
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
  const env = containerEnv(parseInspect(splitSections(output).inspect));
  return { status, env, secrets: secretValues(env) };
}

function assertSupported(supported: boolean, type: ControllerType) {
  if (!supported) {
    throw new ServerError(
      `The panel can't do this for this ${CONTROLLERS[type].label} installation`,
      "ControllerUnsupported",
    );
  }
}

export async function linkServerController(
  serverId: string,
  input: LinkControllerInput,
): Promise<ServerResponse> {
  return audited(serverId, "link", async (session, describe) => {
    const { machine } = input;
    if (machine) {
      assertResourceId(machine.projectId);
      assertCloudServerId(machine.machineId);
    }
    const container = parseInput(containerNameSchema, input.container);
    describe({
      ...(machine && {
        projectId: machine.projectId,
        machineId: machine.machineId,
      }),
      container,
    });
    if (machine) assertProjectAccess(session, machine.projectId);
    // The type comes from the machine, so a link never points at some other container
    const read = async (conn: Client) =>
      parseTargets(await runControllerScript(conn, TARGETS_SCRIPT));
    const targets = await (machine
      ? withMachine(machine.projectId, machine.machineId, read)
      : withServerMachine(serverId, read));
    const found = targets.find(
      (target) => target.controller?.container === container,
    )?.controller;
    if (!found) {
      throw new ServerError(
        "There is no known server controller in that container",
        "NotFound",
      );
    }
    await saveLink(serverId, machine, container, found.type);
  });
}

async function saveLink(
  serverId: string,
  machine: ControllerMachineRef,
  container: string,
  type: ControllerType,
) {
  const db = getClient();
  const server = await db.servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
  const data = {
    type,
    projectId: machine?.projectId ?? null,
    cloudServerId: machine?.machineId ?? null,
    container,
  };
  await db.serverControllers.upsert({
    where: { serverId },
    create: { serverId, ...data },
    update: data,
  });
  await controllerChanged(serverId);
}

// Gives the panel SSH access to the machine of a server that is in no cloud project. Every
// connection gets a new key, so a key never works for another host than it was made for.
export async function connectServerMachine(
  serverId: string,
  input: ConnectMachineSchemaType,
): Promise<ServerResponse<{ keyInstalled: boolean }>> {
  return audited(serverId, "machine.connect", async (_, describe) => {
    const { host, sshPort, username, password, ...rest } = parseInput(
      ConnectMachineSchema,
      input,
    );
    describe({ host, sshPort, username, withPassword: !!password });
    requireServerCredentialsKey();
    await assertReachableFromEveryNode(host);
    await assertMachineUnused(serverId);

    const keys = generateSSHKeyPair();
    let hostKeyFingerprint = rest.hostKeyFingerprint || null;
    if (password) {
      const conn = await connectToSSHServer(
        host,
        sshPort,
        username,
        { password },
        {
          hostKeyFingerprint,
          save: async (fingerprint) => {
            hostKeyFingerprint = fingerprint;
          },
        },
      );
      try {
        await executeSSHScript(conn, installKeyScript(keys.publicKey));
      } finally {
        conn.end();
      }
    } else if (hostKeyFingerprint) {
      // Check the expected host key before saving; the login itself fails until the key is added
      await connectToSSHServer(host, sshPort, username, keys.privateKey, {
        hostKeyFingerprint,
        save: async () => {},
      }).then(
        (conn) => conn.end(),
        (error) => {
          if (
            error instanceof ServerError &&
            error.name === "SSHHostKeyMismatch"
          )
            throw error;
        },
      );
    }
    const data = {
      host,
      sshPort,
      username,
      publicKey: keys.publicKey,
      privateKey: encryptServerPassword(keys.privateKey),
      hostKeyFingerprint,
    };
    await getClient().serverMachines.upsert({
      where: { serverId },
      create: { serverId, ...data },
      update: data,
    });
    return { keyInstalled: !!password };
  });
}

export async function disconnectServerMachine(
  serverId: string,
): Promise<ServerResponse> {
  return audited(serverId, "machine.disconnect", async () => {
    await assertMachineUnused(serverId);
    await getClient().serverMachines.deleteMany({ where: { serverId } });
  });
}

// Also refuses deleted servers, which keep their id
async function assertMachineUnused(serverId: string) {
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { controller: { select: { projectId: true } } },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
  if (server.controller && !server.controller.projectId) {
    throw new ServerError(
      "Unlink the controller before changing its machine",
      "ValidationError",
    );
  }
}

// The GBX service turns off chat commands the linked controller also has
const controllerChanged = (serverId: string) =>
  publishServerEvent({ type: "server.updated", serverId });

export async function unlinkServerController(
  serverId: string,
): Promise<ServerResponse> {
  return audited(serverId, "unlink", async (_, describe) => {
    const link = await findControllerLink(serverId);
    describe({ type: link?.type, container: link?.container });
    await getClient().serverControllers.deleteMany({ where: { serverId } });
    await controllerChanged(serverId);
  });
}

export async function controllerPowerAction(
  serverId: string,
  action: ControllerPowerAction,
): Promise<ServerResponse> {
  // Runs before the audit, because the action is part of its name
  if (!["start", "stop", "restart"].includes(action)) {
    throw new ServerError("Invalid action", "ValidationError");
  }
  return audited(serverId, action, () =>
    onLinkedMachine(serverId, async (conn, link) => {
      await runControllerScript(
        conn,
        powerScript(link.container, link.type, action),
      );
      if (action !== "start") await clearControllerUi(serverId);
    }),
  );
}

// Returns the versions before and after, null when unknown
export async function updateServerController(
  serverId: string,
): Promise<ServerResponse<{ from: string | null; to: string | null }>> {
  return audited(serverId, "update", () =>
    onLinkedMachine(serverId, async (conn, link) => {
      const { status, secrets } = await inspectController(conn, link);
      assertSupported(status.capabilities.update, link.type);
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

export async function saveControllerSettings(
  serverId: string,
  settings: ControllerSettings,
  // PyPlanet only: fail instead of restarting it
  live = false,
): Promise<ServerResponse> {
  return audited(serverId, "settings", (_, describe) => {
    const input = parseInput(controllerSettingsSchema, settings);
    describe({
      ...input,
      ...("secret" in input && { secret: input.secret ? "*****" : undefined }),
    });
    return onLinkedMachine(serverId, async (conn, link) => {
      if (input.type !== link.type) {
        throw new ServerError(
          "These settings are for another controller",
          "ValidationError",
        );
      }
      const { status, env, secrets } = await inspectController(conn, link);
      assertSupported(status.capabilities.settings, link.type);
      if (input.type === "evosc") {
        await runControllerScript(
          conn,
          evoscWriteSettingsScript(link.container, input),
          secrets,
        );
        return;
      }
      if (input.type === "pyplanet") {
        // New master admins only go in the database, so they can still be demoted in game
        const current = pyplanetOwners(env);
        const owners = keptOwners(current, input.admins);
        const sameOwners = owners.length === current.length;
        if (live && !sameOwners) {
          throw new ServerError(
            "Removing or demoting an owner needs a restart of PyPlanet. Reload the page and try again.",
            "ValidationError",
          );
        }
        await runControllerScript(
          conn,
          live
            ? pyplanetLiveAdminsScript(link.container, input.admins)
            : pyplanetWriteAdminsScript(
                link.container,
                input.admins,
                sameOwners ? null : owners,
              ),
          secrets,
        );
        return;
      }
      if (input.type === "maniacontrol") {
        await runControllerScript(
          conn,
          maniacontrolWriteAdminsScript(link.container, input.admins),
          secrets,
        );
        return;
      }
      await runControllerScript(
        conn,
        envScript(link.container, link.type, settingsEnv(input, env)),
        "secret" in input ? [...secrets, input.secret] : secrets,
      );
    });
  });
}

// The env file values of a controller's settings; the current environment fills what isn't sent
function settingsEnv(
  input: Exclude<ControllerSettings, { type: "evosc" | "pyplanet" }>,
  env: Record<string, string>,
): Record<string, string> {
  const admins = input.admins.join(",");
  switch (input.type) {
    case "maniacontrol":
      return { MC_ADMINS: admins };
    case "minicontrol": {
      // Without an identifier the stored secret has no use
      const secret = input.identifier ? input.secret || env.SECRET || "" : "";
      const { excludedPlugins } = controllerForProvisioning({
        ...input,
        secret,
        excludedPlugins: excludedMiniControlPlugins(env),
      })!;
      return {
        MINI_ADMINS: admins,
        MINI_CONTACT_INFO: input.contactInfo,
        MINI_IDENTIFIER: input.identifier,
        MINI_SECRET: secret,
        MINI_EXCLUDED_PLUGINS: excludedPlugins.join(","),
      };
    }
  }
}

// Every plugin that isn't listed gets disabled
export async function saveControllerPlugins(
  serverId: string,
  enabled: string[],
): Promise<ServerResponse> {
  return audited(serverId, "plugins", (_, describe) => {
    const ids = parseInput(controllerPluginIdsSchema, enabled);
    describe({ enabled: ids });
    return onLinkedMachine(serverId, async (conn, link) => {
      const { status, env, secrets } = await inspectController(conn, link);
      assertSupported(status.capabilities.plugins, link.type);
      if (link.type !== "minicontrol") {
        await runControllerScript(
          conn,
          writePluginsScript(link.container, link.type, ids),
          secrets,
        );
        await clearControllerUi(serverId);
        return;
      }
      if (
        ids.includes(WORLD_RECORDS_PLUGIN) &&
        !(env.IDENTIFIER?.trim() && env.SECRET?.trim())
      ) {
        throw new ServerError(
          `MiniControl doesn't start with ${WORLD_RECORDS_PLUGIN} until it has a Trackmania API identifier and secret. Add them in its settings first.`,
          "ValidationError",
        );
      }
      const known = parsePlugins(
        await runControllerScript(
          conn,
          readPluginsScript(link.container, link.type),
          secrets,
        ),
        link.type,
      ).map((plugin) => plugin.id);
      const excluded = [
        // Exclusions of plugins this version doesn't have stay as they are
        ...excludedMiniControlPlugins(env).filter((id) => !known.includes(id)),
        ...known.filter((id) => !ids.includes(id)),
      ];
      await runControllerScript(
        conn,
        envScript(link.container, link.type, {
          MINI_EXCLUDED_PLUGINS: excluded.join(","),
        }),
        secrets,
      );
      await clearControllerUi(serverId);
    });
  });
}

// Adds a controller, or replaces the one that runs there
export async function installServerController(
  serverId: string,
  input: InstallControllerInput,
): Promise<ServerResponse> {
  return audited(serverId, "install", async (session, describe) => {
    const { projectId, machineId, serverNumber } = input;
    assertResourceId(projectId);
    assertCloudServerId(machineId);
    assertServerNumber(serverNumber);
    const controller = parseInput(ServerControllerSchema, input.controller);
    describe({ projectId, machineId, serverNumber, type: controller.type });
    assertProjectAccess(session, projectId);
    const link = await findControllerLink(serverId);
    if (
      link &&
      (link.projectId !== projectId ||
        link.cloudServerId !== machineId ||
        !link.container.startsWith(`stack-${serverNumber}-`))
    ) {
      throw new ServerError(
        "Unlink the current controller before installing one elsewhere",
        "ValidationError",
      );
    }
    const env = installEnv(controller);
    await withMachine(projectId, machineId, async (conn, machine) => {
      await changeStack(conn, serverNumber, { type: controller.type, env });
      await clearControllerUi(serverId);
      await saveLink(
        serverId,
        { projectId, machineId },
        stackContainer(serverNumber, controller.type),
        controller.type,
      );
      await tagStack(machine, serverNumber, controller.type);
    });
  });
}

export async function removeServerController(
  serverId: string,
): Promise<ServerResponse> {
  return audited(serverId, "remove", async (session, describe) => {
    const link = await requireControllerLink(serverId);
    describe({ type: link.type, container: link.container });
    const { projectId, cloudServerId } = link;
    if (!projectId || !cloudServerId) {
      throw new ServerError(
        "The panel can only remove controllers from machines in a cloud project. Unlink it instead.",
        "ControllerUnsupported",
      );
    }
    assertProjectAccess(session, projectId);
    const serverNumber = Number(link.container.match(/^stack-(\d)-/)?.[1]);
    assertServerNumber(serverNumber);
    await withMachine(projectId, cloudServerId, async (conn, machine) => {
      await changeStack(conn, serverNumber, null);
      await clearControllerUi(serverId);
      await getClient().serverControllers.deleteMany({ where: { serverId } });
      await controllerChanged(serverId);
      await tagStack(machine, serverNumber, null);
    });
  });
}

function assertServerNumber(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_STACK_NUMBER) {
    throw new ServerError(
      "Invalid Trackmania server number",
      "InvalidTMServerNumber",
    );
  }
}

// The setup form is looser than the settings form, so its values pass the same checks here
function installEnv(
  controller: InstallControllerInput["controller"],
): Record<string, string> {
  if (controller.type === "evosc") return {};
  if (controller.type !== "minicontrol") {
    const admins = parseInput(adminLoginsSchema, controller.admins);
    return controller.type === "pyplanet"
      ? { PY_ADMINS: admins.join(",") }
      : settingsEnv({ type: controller.type, admins }, {});
  }
  const { excludedPlugins, ...rest } = controller;
  const settings = parseInput(controllerSettingsSchema, rest);
  const plugins = parseInput(controllerPluginIdsSchema, excludedPlugins);
  return settings.type === "minicontrol"
    ? settingsEnv(settings, { EXCLUDED_PLUGINS: plugins.join(",") })
    : {};
}

async function changeStack(
  conn: Client,
  serverNumber: number,
  next: { type: ControllerType; env: Record<string, string> } | null,
) {
  const facts = parseStackFacts(
    await runControllerScript(conn, stackFactsScript(serverNumber)),
  );
  if (!facts.services.some(({ service }) => service === "dedicated")) {
    throw new ServerError(
      "Trackmania server not found on this machine",
      "CloudStackNotFound",
    );
  }
  const plan = planController(
    facts,
    next,
    stackTemplates(),
    localControllerDatabase(),
  );
  await runControllerScript(
    conn,
    applyPlanScript(
      serverNumber,
      facts.dir,
      plan,
      next?.type ?? null,
      pyplanetSettings(),
    ),
    [
      plan.env.DB_PASSWORD ?? "",
      plan.env.DB_ROOT_PASSWORD ?? "",
      next?.env.MINI_SECRET ?? "",
    ],
  );
}

// The game keeps showing a stopped controller's windows and HUD changes until someone undoes them.
// The controller itself is done by now, so a failure is only logged.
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

// The cloud pages read a stack's controller from this tag. The change on the machine is done by
// now, so a failure (such as a full AWS tag list) only shows up there.
async function tagStack(
  { provider, server }: { provider: CloudProvider; server: CloudServer },
  serverNumber: number,
  type: ControllerType | null,
) {
  const key = `${serverNumber}.servercontroller.type`;
  const tags = { ...server.tags };
  if (type) tags[key] = type;
  else delete tags[key];
  try {
    await provider.setTags(server.id, tags);
  } catch (error) {
    logger.warn(
      { meta: { module: "controllers", machineId: server.id }, error },
      "Could not update the controller tag of a machine",
    );
  }
}
