import { getClient } from "@/lib/dbclient";
import { publishServerEvent } from "@/lib/gbx-service";
import { ServerError } from "@/types/responses";
import { Prisma } from "@tmcontrolpanel/db";
import { themeSettingSchema } from "@tmcontrolpanel/shared";
import "server-only";
import { logAudit } from "./audit-logs";

export function parseThemeInput(theme: unknown) {
  if (theme === null) return Prisma.DbNull;
  const result = themeSettingSchema.safeParse(theme);
  if (!result.success)
    throw new ServerError("Invalid theme preset", "InvalidTheme");
  return result.data;
}

// The caller checks that the user administers the server
export async function saveServerTheme(
  userId: string | null,
  serverId: string,
  theme: { preset: string } | null,
): Promise<void> {
  const { count } = await getClient().servers.updateMany({
    where: { id: serverId, deletedAt: null },
    data: { theme: parseThemeInput(theme) },
  });
  if (count === 0) throw new ServerError("Server not found", "NotFound");
  await logAudit(userId, serverId, "server.theme.edit", { theme });
  await publishServerEvent({ type: "server.updated", serverId });
}

// These servers may render with a group's theme, so they reload it
export async function publishThemeChange(serverIds: string[]): Promise<void> {
  const servers = await getClient().servers.findMany({
    where: { id: { in: [...new Set(serverIds)] }, deletedAt: null },
    select: { id: true },
  });
  await Promise.all(
    servers.map(({ id }) =>
      publishServerEvent({ type: "server.updated", serverId: id }),
    ),
  );
}

export async function groupServerIds(groupId: string): Promise<string[]> {
  const rows = await getClient().groupServers.findMany({
    where: { groupId },
    select: { serverId: true },
  });
  return rows.map((row) => row.serverId);
}
