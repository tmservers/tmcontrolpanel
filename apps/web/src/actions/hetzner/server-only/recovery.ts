import { axiosHetzner } from "@/lib/axios/hetzner";
import { restartStackScript } from "@/lib/cloud/stacks";
import { assertNumericId } from "@/lib/resource-id";
import { connectToSSHServer, executeSSHScript } from "@/lib/ssh";
import { ServerError } from "@/types/responses";
import "server-only";
import { getDBHetznerServer } from "../../database/server-only/hetzner-servers";
import {
  HETZNER_DIR_SHELL,
  getApiToken,
  getHetznerServer,
  setRateLimit,
} from "../util";

// Restarts one Trackmania stack over SSH; callers check permissions first
export async function restartTrackmaniaStack(
  projectId: string,
  serverId: number,
  tmServerNumber: number,
): Promise<void> {
  if (!Number.isInteger(tmServerNumber) || tmServerNumber < 0) {
    throw new ServerError(
      "Invalid Trackmania server number",
      "InvalidTMServerNumber",
    );
  }

  const hetznerServer = await getHetznerServer(projectId, serverId);
  if (!hetznerServer) {
    throw new ServerError("Server not found", "HetznerServerNotFound");
  }

  const labels = hetznerServer.labels || {};
  if (parseInt(labels[`${tmServerNumber}.version`] || "0") < 1) {
    throw new ServerError(
      "Server version is outdated",
      "OutdatedServerVersion",
    );
  }

  const dbHetznerServer = await getDBHetznerServer(projectId, serverId);
  if (!dbHetznerServer) {
    throw new ServerError("DB Server not found", "DBHetznerServerNotFound");
  }
  if (!dbHetznerServer.privateKey) {
    throw new ServerError(
      "SSH private key not found for the server",
      "SSHPrivateKeyNotFound",
    );
  }

  const sshConn = await connectToSSHServer(
    hetznerServer.public_net.ipv4?.ip || "",
    22,
    "root",
    Buffer.from(dbHetznerServer.privateKey),
    dbHetznerServer,
  );
  try {
    const result = await executeSSHScript(
      sshConn,
      restartStackScript(HETZNER_DIR_SHELL, tmServerNumber),
    );
    if (result.stderr) {
      throw new ServerError(
        `Error executing command on server: ${result.stderr}`,
        "SSHCommandExecutionError",
      );
    }
  } finally {
    sshConn.end();
  }
}

// Hard reset of the whole machine, like pressing its reset button
export async function resetHetznerServer(
  projectId: string,
  serverId: number,
): Promise<void> {
  assertNumericId(serverId);
  const token = await getApiToken(projectId);
  const res = await axiosHetzner.post(
    `/servers/${serverId}/actions/reset`,
    {},
    { headers: { Authorization: `Bearer ${token}` } },
  );
  await setRateLimit(projectId, res);
}
