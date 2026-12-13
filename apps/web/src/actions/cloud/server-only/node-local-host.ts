import { isNodeLocalHost } from "@/lib/cloud/ssh-provisioning";
import { gbxService } from "@/lib/gbx-service";
import { ServerError } from "@/types/responses";
import "server-only";

// With GBX workers on several hosts, "this host" points at a different machine per node
export async function assertReachableFromEveryNode(
  host: string,
): Promise<void> {
  if (!isNodeLocalHost(host)) return;
  const overview = await gbxService.clusterOverview().catch(() => null);
  const nodes = new Set(overview?.workers.map((w) => w.nodeId));
  if (nodes.size > 1) {
    throw new ServerError(
      `${host} means a different machine on each of the ${nodes.size} GBX nodes. Use an address every node reaches, such as a private network (WireGuard) IP or the public IP.`,
      "CloudHostNodeLocal",
    );
  }
}
