import { logger } from "@/lib/logger";
import { getPublicStatus } from "@/services/public-status";
import type { ServerResponse } from "@/types/responses";
import type { PublicStatus } from "@tmcontrolpanel/shared";
import { NextResponse } from "next/server";

// Unauthenticated: the slug is the only credential, and the payload is already public
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  try {
    const status = await getPublicStatus(slug);
    if (!status) {
      return NextResponse.json<ServerResponse<PublicStatus | undefined>>(
        { data: undefined, error: "Status page not found", code: "NotFound" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json<ServerResponse<PublicStatus>>(
      { data: status },
      {
        headers: {
          "Cache-Control": "public, max-age=10, stale-while-revalidate=30",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (error) {
    logger.error({ err: error }, "Failed to build public status");
    return NextResponse.json<ServerResponse<PublicStatus | undefined>>(
      { data: undefined, error: "Status unavailable", code: "Unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
