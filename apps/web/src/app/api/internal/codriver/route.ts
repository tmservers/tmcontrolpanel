import { clearTurns } from "@/lib/codriver/conversation";
import { handleCodriverRequest } from "@/lib/codriver/handle";
import { clearPending } from "@/lib/codriver/pending";
import { codriverEventStream } from "@/lib/codriver/stream";
import { MAX_REQUEST_LENGTH } from "@/lib/codriver/text";
import { getClient } from "@/lib/dbclient";
import {
  internalTokenConfigured,
  validInternalToken,
} from "@/lib/internal-auth";
import { type CodriverProgress } from "@tmcontrolpanel/shared";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  serverId: z.string().min(1).max(64),
  login: z.string().min(1).max(64),
  // The runner rejects anything over its own limit with a reply the player sees
  text: z.string().max(MAX_REQUEST_LENGTH),
  // The in-game window's Clear: forgets the conversation and any open question
  clear: z.literal(true).optional(),
});

// Chat messages for Codriver, forwarded by the GBX service. The login comes from the dedicated
// server, which has authenticated the player; roles are always looked up here.
export async function POST(request: Request) {
  // Off unless a token of the same strength as the other service secrets is set
  if (!internalTokenConfigured()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!validInternalToken(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const server = await getClient().servers.findFirst({
    where: { id: body.data.serverId, deletedAt: null },
    select: { id: true },
  });
  if (!server) {
    return NextResponse.json({ error: "Server not found" }, { status: 404 });
  }

  const { clear, ...message } = body.data;
  // The status lets the in-game window offer Confirm and Cancel
  const answer = async (onProgress?: (progress: CodriverProgress) => void) => {
    if (clear) {
      await Promise.all([
        clearTurns(message.serverId, message.login, "game"),
        clearPending(message.serverId, message.login, "game"),
      ]);
      return { status: "done", reply: "Conversation cleared." };
    }
    const { status, reply } = await handleCodriverRequest({
      ...message,
      source: "game",
      ...(onProgress ? { onProgress } : {}),
    });
    return { status, reply };
  };

  // Newer GBX services ask for a stream so the player sees progress
  if (request.headers.get("accept")?.includes("text/event-stream")) {
    return codriverEventStream(answer, request.signal);
  }

  return NextResponse.json(
    { data: await answer() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
