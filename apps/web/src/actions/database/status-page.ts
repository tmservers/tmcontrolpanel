"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import {
  clearPublicStatusCache,
  statusPagePermissions,
  type ServerStatusPage,
} from "@/services/public-status";
import { ServerError, ServerResponse } from "@/types/responses";
import { statusPageSettingsSchema } from "@tmcontrolpanel/shared";
import { randomBytes } from "node:crypto";
import { withAudit } from "./server-only/audit-logs";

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

export async function saveServerStatusPage(
  serverId: string,
  input: unknown,
): Promise<ServerResponse<ServerStatusPage>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    statusPagePermissions(serverId),
    async (session) => {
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
        () => [session.user.id, serverId, "server.status-page.update", values],
      );
      clearPublicStatusCache(saved.slug);
      return toResult(saved);
    },
  );
}

// A new slug retires the old public URL, embeds and badges
export async function regenerateServerStatusPageSlug(
  serverId: string,
): Promise<ServerResponse<ServerStatusPage>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(
    statusPagePermissions(serverId),
    async (session) => {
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
        () => [session.user.id, serverId, "server.status-page.regenerate", {}],
      );
      clearPublicStatusCache(current.slug);
      return toResult(saved);
    },
  );
}
