import {
  rebootCloudMachine,
  restartCloudStack,
} from "@/actions/cloud/server-only/recovery";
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
// settings, which only cloud project admins can point at a machine; the request can't choose either.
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
    cloudServerId,
    tmServerNumber,
  } = settings;
  if (action === "restart" && tmServerNumber === null) {
    return reply({ ok: false, error: "No Trackmania server number set" }, 409);
  }
  const project = projectId
    ? await getClient().cloudProjects.findFirst({
        where: { id: projectId, deletedAt: null },
        select: { id: true, provider: true },
      })
    : null;
  if (!project) {
    return reply({ ok: false, error: "The cloud project is gone" }, 409);
  }
  const hetzner = (project.provider ?? "hetzner") === "hetzner";
  // Hetzner machines are stored by their numeric id as text
  const hetznerServerId = hetzner ? Number(cloudServerId) : null;
  if (
    !cloudServerId ||
    (hetzner &&
      !(Number.isSafeInteger(hetznerServerId) && hetznerServerId! > 0))
  ) {
    return reply({ ok: false, error: "No machine is linked" }, 409);
  }

  if (!hetzner) {
    const machine = await getClient().cloudServers.findFirst({
      where: {
        projectId: project.id,
        externalId: cloudServerId,
        deletedAt: null,
      },
      select: { stoppedOnPurposeAt: true },
    });
    if (machine?.stoppedOnPurposeAt) {
      return reply(
        { ok: false, error: "The machine was stopped on purpose" },
        409,
      );
    }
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

  const details = {
    action,
    reason,
    attempt,
    provider: project.provider ?? "hetzner",
    cloudServerId,
    tmServerNumber,
  };
  try {
    if (hetzner && action === "restart") {
      await restartTrackmaniaStack(
        project.id,
        hetznerServerId!,
        tmServerNumber!,
      );
    } else if (hetzner) {
      await resetHetznerServer(project.id, hetznerServerId!);
    } else if (action === "restart") {
      await restartCloudStack(project.id, cloudServerId, tmServerNumber!);
    } else {
      await rebootCloudMachine(project.id, cloudServerId);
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
