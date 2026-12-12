import { createHash, timingSafeEqual } from "node:crypto";

// RFC 7636: verifier is 43-128 unreserved characters; an S256 challenge is 43 base64url characters
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

export const isValidCodeChallenge = (value: string) => CHALLENGE.test(value);
export const isValidCodeVerifier = (value: string) => VERIFIER.test(value);

export function s256Challenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

// Constant-time comparison of two strings of any length
export function safeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  return (
    isValidCodeVerifier(verifier) &&
    safeEqual(s256Challenge(verifier), challenge)
  );
}
