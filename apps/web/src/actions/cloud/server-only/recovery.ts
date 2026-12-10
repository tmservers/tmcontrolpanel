import {
  STACK_DIR_SHELL,
  listStacks,
  restartStackScript,
} from "@/lib/cloud/stacks";
import { executeSSHScript } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import "server-only";
import {
  connectToCloudMachine,
  getCloudMachine,
  getProvisioningProvider,
} from "./machines";

// Restarts one stack on a Lightsail or own-VPS machine; callers check permissions first
export async function restartCloudStack(
  projectId: string,
  serverId: string,
  serverNumber: number,
): Promise<void> {
  const provider = await getProvisioningProvider(projectId);
  const server = await getCloudMachine(provider, serverId);
  if (
    !listStacks(server.name, server.tags).some((s) => s.number === serverNumber)
  ) {
    throw new ServerError(
      "Trackmania server not found on this machine",
      "CloudStackNotFound",
    );
  }
  const conn = await connectToCloudMachine(projectId, server);
  try {
    await executeSSHScript(
      conn,
      restartStackScript(STACK_DIR_SHELL, serverNumber),
    );
  } finally {
    conn.end();
  }
}

// Provider reboot: a Lightsail reboot, or an SSH reboot on an own VPS
export async function rebootCloudMachine(
  projectId: string,
  serverId: string,
): Promise<void> {
  const provider = await getProvisioningProvider(projectId);
  await getCloudMachine(provider, serverId);
  await provider.reboot(serverId);
}
