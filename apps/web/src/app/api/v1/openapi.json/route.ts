import { buildOpenApiDocument } from "@/lib/public-api/openapi";
import { requestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";

// The document only changes with a deploy; just the server URL depends on the request
let document: ReturnType<typeof buildOpenApiDocument> | undefined;

export function GET(request: Request) {
  document ??= buildOpenApiDocument();
  const origin = requestOrigin(request.headers, request.url);
  // OAuth lives at the panel root, so its operations carry their own server
  const paths = Object.fromEntries(
    Object.entries(document.paths ?? {}).map(([path, item]) => [
      path,
      Object.fromEntries(
        Object.entries(item).map(([method, operation]) => [
          method,
          operation && typeof operation === "object" && "servers" in operation
            ? { ...operation, servers: [{ url: origin }] }
            : operation,
        ]),
      ),
    ]),
  );
  return NextResponse.json({
    ...document,
    paths,
    servers: [{ url: `${origin}/api/v1` }],
  });
}
