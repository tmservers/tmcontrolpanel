import { logAudit } from "@/actions/database/server-only/audit-logs";
import {
  resetHetznerServer,
  restartTrackmaniaStack,
} from "@/actions/hetzner/server-only/recovery";
import { getClient } from "@/lib/dbclient";
import {
  internalTokenConfigured,
  validInternalToken,
} from "@/lib/internal-auth";
import { logger } from "@/lib/logger";
import { getRedisClient } from "@/lib/redis";
import { getErrorMessage } from "@/lib/utils";
import {
  watchdogRecoveryRequestSchema,
  type WatchdogRecoveryResponse,
} from "@tmcontrolpanel/shared";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// One recovery per server at a time, also across GBX workers during a handover
const LOCK_SECONDS = 60;

const reply = (body: WatchdogRecoveryResponse, status = 200) =>
  NextResponse.json(body, { status });

// Recovery requested by the GBX health watchdog. The action and target come from the stored
// settings, which only Hetzner admins can point at a machine; the request can't choose either.
export async function POST(request: Request) {
  if (!internalTokenConfigured()) {
    return reply({ ok: false, error: "Not found" }, 404);
  }
  if (!validInternalToken(request.headers.get("authorization"))) {
    return reply({ ok: false, error: "Unauthorized" }, 401);
  }

  const body = watchdogRecoveryRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!body.success) {
    return reply({ ok: false, error: "Invalid request" }, 400);
  }
  const { serverId, action, reason, attempt } = body.data;

  const server = await getClient().servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { id: true, watchdog: true },
  });
  const settings = server?.watchdog;
  if (!settings) {
    return reply({ ok: false, error: "Server not found" }, 404);
  }
  if (!settings.enabled || settings.action !== action) {
    return reply(
      { ok: false, error: "The watchdog is not set up for this action" },
      409,
    );
  }
  const {
    hetznerProjectId: projectId,
    hetznerServerId,
    tmServerNumber,
  } = settings;
  if (!projectId || !hetznerServerId) {
    return reply({ ok: false, error: "No Hetzner machine is linked" }, 409);
  }
  if (action === "restart" && !tmServerNumber) {
    return reply({ ok: false, error: "No Trackmania server number set" }, 409);
  }
  const project = await getClient().hetznerProjects.findFirst({
    where: { id: projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) {
    return reply({ ok: false, error: "The Hetzner project is gone" }, 409);
  }

  const redis = await getRedisClient();
  const locked = await redis.set(
    `watchdog:recovery:${serverId}`,
    "1",
    "EX",
    LOCK_SECONDS,
    "NX",
  );
  if (locked !== "OK") {
    return reply({ ok: false, error: "A recovery is already running" }, 429);
  }

  const details = { action, reason, attempt, hetznerServerId, tmServerNumber };
  try {
    if (action === "restart") {
      await restartTrackmaniaStack(projectId, hetznerServerId, tmServerNumber!);
    } else {
      await resetHetznerServer(projectId, hetznerServerId);
    }
  } catch (error) {
    const message = getErrorMessage(error).slice(-500);
    logger.warn(
      { meta: { module: "watchdog", serverId }, error },
      "Watchdog recovery failed",
    );
    await logAudit(null, serverId, "server.watchdog.recover", details, message);
    return reply({ ok: false, error: message }, 502);
  }

  await logAudit(null, serverId, "server.watchdog.recover", details);
  return reply({ ok: true });
}
