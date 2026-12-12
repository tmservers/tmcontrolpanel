import { actorForLogin } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { ServerError } from "@/types/responses";
import { canViewServer } from "@tmcontrolpanel/shared";
import "server-only";

// Throws unless every listed server and group exists and the user reaches it right now
// (live roles, not the session token's, so a just-removed role cannot be listed)
export async function assertWithinReach(
  login: string,
  serverIds: string[],
  groupIds: string[],
): Promise<void> {
  const { claims } = await actorForLogin(login);
  const db = getClient();
  if (serverIds.length > 0) {
    const live = await db.servers.count({
      where: { id: { in: serverIds }, deletedAt: null },
    });
    if (
      live !== serverIds.length ||
      !serverIds.every((id) => canViewServer(claims, id))
    ) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }
  }
  if (groupIds.length > 0) {
    const live = await db.groups.count({
      where: { id: { in: groupIds }, deletedAt: null },
    });
    if (
      live !== groupIds.length ||
      !groupIds.every(
        (id) => claims.admin || claims.groups.some((g) => g.id === id),
      )
    ) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }
  }
}
