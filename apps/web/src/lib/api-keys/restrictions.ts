import { actorForLogin } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { ServerError } from "@/types/responses";
import { canViewServer, reachesAllServers } from "@tmcontrolpanel/shared";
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

// Decides what a new personal token or OAuth grant stores. null means "all of that kind" and is
// only produced on purpose; picking one kind leaves the other empty rather than unrestricted.
export async function resolveNewRestrictions(
  login: string,
  input: { serverIds: string[]; groupIds: string[]; fullAccess: boolean },
): Promise<{
  serverIds: string[] | null;
  groupIds: string[] | null;
  projectIds: string[] | null;
}> {
  const serverIds = [...new Set(input.serverIds)];
  const groupIds = [...new Set(input.groupIds)];
  const picked = serverIds.length > 0 || groupIds.length > 0;

  if (picked && input.fullAccess) {
    throw new ServerError(
      "Pick servers or groups, or choose full panel access, not both",
      "ValidationError",
    );
  }
  await assertWithinReach(login, serverIds, groupIds);
  // There is no project picker yet, so a restricted token reaches no cloud projects
  if (picked) return { serverIds, groupIds, projectIds: [] };

  const { claims } = await actorForLogin(login);
  if (reachesAllServers(claims) && !input.fullAccess) {
    throw new ServerError(
      "Pick servers or groups, or confirm full panel access",
      "ValidationError",
    );
  }
  return { serverIds: null, groupIds: null, projectIds: null };
}
