import { listOAuthClients } from "@/lib/oauth/clients";
import { oauthMetadata } from "@/lib/oauth/metadata";
import { requestOrigin } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";

export function GET(req: NextRequest) {
  // No registered client means the panel offers no OAuth
  if (listOAuthClients().length === 0) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(oauthMetadata(requestOrigin(req.headers, req.url)), {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}
