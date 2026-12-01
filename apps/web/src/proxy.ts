import { NextResponse, type NextRequest } from "next/server";

// Signed-out visitors get the landing page at / instead of a redirect to /login,
// so the root URL is the indexable homepage
export function proxy(request: NextRequest) {
  const hasSession = request.cookies
    .getAll()
    .some((c) => /^(__Secure-)?next-auth\.session-token/.test(c.name));

  if (hasSession) return NextResponse.next();
  return NextResponse.rewrite(new URL("/login", request.url));
}

export const config = { matcher: "/" };
