import { requirePermission, type Actor } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  clearPublicStatusCache,
  statusPagePermissions,
  type ServerStatusPage,
} from "@/services/public-status";
import { ServerError } from "@/types/responses";
import { statusPageSettingsSchema } from "@tmcontrolpanel/shared";
import { randomBytes } from "node:crypto";
import "server-only";
import { withAudit } from "./audit-logs";

const newSlug = () => randomBytes(18).toString("base64url");

const pageSelect = {
  slug: true,
  enabled: true,
  showPlayers: true,
  showLeaderboard: true,
  showMatches: true,
  showRecords: true,
} as const;

async function requireServer(serverId: string) {
  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
}

function toResult(row: {
  slug: string;
  enabled: boolean;
  showPlayers: boolean;
  showLeaderboard: boolean;
  showMatches: boolean;
  showRecords: boolean;
}): ServerStatusPage {
  const { slug, ...settings } = row;
  return { slug, settings };
}

export async function saveServerStatusPageAs(
  actor: Actor,
  serverId: string,
  input: unknown,
): Promise<ServerStatusPage> {
  requirePermission(actor, statusPagePermissions(serverId));
  const parsed = statusPageSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new ServerError(
      parsed.error.issues.map((i) => i.message).join("; "),
      "ValidationError",
    );
  }
  const values = parsed.data;
  await requireServer(serverId);

  const saved = await withAudit(
    (tx) =>
      tx.serverStatusPages.upsert({
        where: { serverId },
        create: { serverId, slug: newSlug(), ...values },
        update: values,
        select: pageSelect,
      }),
    () => [actor.userId, serverId, "server.status-page.update", values],
  );
  clearPublicStatusCache(saved.slug);
  return toResult(saved);
}

// A new slug retires the old public URL, embeds and badges
export async function regenerateServerStatusPageSlugAs(
  actor: Actor,
  serverId: string,
): Promise<ServerStatusPage> {
  requirePermission(actor, statusPagePermissions(serverId));
  await requireServer(serverId);
  const db = getClient();
  const current = await db.serverStatusPages.findUnique({
    where: { serverId },
    select: { slug: true },
  });
  if (!current) {
    throw new ServerError("Save the status page first", "NotFound");
  }

  const saved = await withAudit(
    (tx) =>
      tx.serverStatusPages.update({
        where: { serverId },
        data: { slug: newSlug() },
        select: pageSelect,
      }),
    () => [actor.userId, serverId, "server.status-page.regenerate", {}],
  );
  clearPublicStatusCache(current.slug);
  return toResult(saved);
}
