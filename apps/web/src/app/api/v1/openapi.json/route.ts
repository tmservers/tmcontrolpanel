import { buildOpenApiDocument } from "@/lib/public-api/openapi";
import { requestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";

// The document only changes with a deploy; just the server URL depends on the request
let document: ReturnType<typeof buildOpenApiDocument> | undefined;

export function GET(request: Request) {
  document ??= buildOpenApiDocument();
  return NextResponse.json({
    ...document,
    servers: [{ url: `${requestOrigin(request.headers, request.url)}/api/v1` }],
  });
}
