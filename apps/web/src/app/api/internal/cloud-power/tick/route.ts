import { runMatchEventTick } from "@/actions/cloud/server-only/match-events";
import { runPowerTick } from "@/actions/cloud/server-only/power";
import {
  internalTokenConfigured,
  validInternalToken,
} from "@/lib/internal-auth";
import { logger } from "@/lib/logger";
import { getRedisClient } from "@/lib/redis";
import { getErrorMessage } from "@/lib/utils";
import type { CloudPowerTickResponse } from "@tmcontrolpanel/shared";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// The GBX service calls this every minute; the lock expires on its own, so runs stay a minute apart
const LOCK_KEY = "cloud-power:tick";
const LOCK_SECONDS = 55;

const reply = (body: CloudPowerTickResponse, status = 200) =>
  NextResponse.json(body, { status });

export async function POST(request: Request) {
  if (!internalTokenConfigured()) {
    return reply({ ok: false, error: "Not found" }, 404);
  }
  if (!validInternalToken(request.headers.get("authorization"))) {
    return reply({ ok: false, error: "Unauthorized" }, 401);
  }

  const redis = await getRedisClient();
  if ((await redis.set(LOCK_KEY, "1", "EX", LOCK_SECONDS, "NX")) !== "OK") {
    return reply({ ok: true, skipped: true });
  }
  // Not awaited: creating a machine takes minutes, and each event holds its own lease
  void runMatchEventTick().catch((error) =>
    logger.warn(
      { meta: { module: "match-events" }, error },
      "Match event tick failed",
    ),
  );
  try {
    return reply({ ok: true, actions: await runPowerTick() });
  } catch (error) {
    logger.warn(
      { meta: { module: "cloud-power" }, error },
      "Power tick failed",
    );
    return reply({ ok: false, error: getErrorMessage(error) }, 500);
  }
}
