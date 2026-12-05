import { logger } from "@/lib/logger";
import { renderStatusBadge } from "@/lib/status-badge";
import { getPublicStatus } from "@/services/public-status";
import type { PublicStatus } from "@tmcontrolpanel/shared";

const headers = {
  "Content-Type": "image/svg+xml; charset=utf-8",
  "Cache-Control": "public, max-age=30",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  try {
    const status = await getPublicStatus(slug);
    return new Response(renderStatusBadge(status), { headers });
  } catch (error) {
    logger.error({ err: error }, "Failed to build public status badge");
    const offline: PublicStatus = {
      name: "Trackmania",
      online: false,
      map: null,
      mode: null,
      playerCount: 0,
      maxPlayers: null,
      players: null,
      leaderboard: null,
      matches: null,
      records: null,
      updatedAt: new Date().toISOString(),
    };
    return new Response(renderStatusBadge(offline), { status: 503, headers });
  }
}
