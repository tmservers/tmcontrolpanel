import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-tmcp-signature";
export const TIMESTAMP_HEADER = "x-tmcp-timestamp";
export const EVENT_HEADER = "x-tmcp-event";
export const DELIVERY_HEADER = "x-tmcp-delivery";

// HMAC-SHA256 over "<timestamp>.<body>", so a captured request can't be replayed later with a new timestamp
export function signWebhook(
  secret: string,
  timestamp: number,
  body: string,
): string {
  const mac = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `sha256=${mac}`;
}

// Receiver-side check, also used in tests and documented for integrators
export function verifyWebhook(
  secret: string,
  timestamp: number,
  body: string,
  signature: string,
): boolean {
  const expected = Buffer.from(signWebhook(secret, timestamp, body));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
