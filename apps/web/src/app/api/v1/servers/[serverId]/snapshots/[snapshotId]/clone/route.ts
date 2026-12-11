import { cloneSnapshotAs } from "@/actions/database/server-only/snapshots";
import { publicApiRoute } from "@/lib/public-api/route";
import { ServerError } from "@/types/responses";
import { cloneSnapshot } from "@tmcontrolpanel/shared/public-api";

export const POST = publicApiRoute(
  cloneSnapshot,
  async ({ actor, principal, params, body }) => {
    // The wrapper only checks the source server; the target must be within the key's reach too
    if (!principal.servers.some((s) => s.id === body.targetServerId)) {
      throw new ServerError(
        "This key cannot reach the target server",
        "Unauthorized",
      );
    }
    return {
      data: await cloneSnapshotAs(
        actor,
        params.serverId,
        params.snapshotId,
        body.targetServerId,
        [...new Set(body.sections)],
      ),
    };
  },
);
