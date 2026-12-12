import { logger } from "@/lib/logger";
import { clientIp, takeBucket } from "@/lib/public-api/route";
import { NextRequest, NextResponse } from "next/server";
import { OAuthError } from "./errors";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };
const MAX_BODY_BYTES = 8 * 1024;

export function oauthJson(body: unknown, status = 200, headers = {}) {
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, ...headers },
  });
}

// Form-encoded body of a token or revocation request
export async function readForm(req: NextRequest): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    throw new OAuthError(
      "invalid_request",
      "Send the request as application/x-www-form-urlencoded",
    );
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    throw new OAuthError("invalid_request", "The request body is too large");
  }
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
    throw new OAuthError("invalid_request", "The request body is too large");
  }
  return new URLSearchParams(text);
}

// A parameter that may appear once only
export function formValue(form: URLSearchParams, name: string): string | null {
  const values = form.getAll(name);
  if (values.length > 1) {
    throw new OAuthError("invalid_request", `Duplicate parameter ${name}`);
  }
  return values[0] ?? null;
}

export function requireFormValue(form: URLSearchParams, name: string): string {
  const value = formValue(form, name);
  if (!value) throw new OAuthError("invalid_request", `Missing ${name}`);
  return value;
}

// Runs an endpoint handler with per-IP rate limiting and RFC 6749 error bodies
export async function oauthEndpoint(
  name: string,
  req: NextRequest,
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    await takeBucket(`oauth:${name}:${clientIp(req)}`, 30, 10);
    return await handler();
  } catch (error) {
    if (error instanceof OAuthError) {
      return oauthJson(
        { error: error.code, error_description: error.message },
        error.status,
      );
    }
    // takeBucket throws an ApiFailure (not exported) with status 429 and a Retry-After header
    const limited = error as {
      status?: number;
      headers?: Record<string, string>;
    };
    if (limited?.status === 429) {
      return oauthJson(
        {
          error: "temporarily_unavailable",
          error_description: "Too many requests",
        },
        429,
        limited.headers,
      );
    }
    logger.error(
      { meta: { type: "api", module: "oauth", function: name }, error },
      "OAuth request failed",
    );
    return oauthJson({ error: "server_error" }, 500);
  }
}
