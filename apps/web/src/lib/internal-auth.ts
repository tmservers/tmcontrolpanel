import { MIN_SECRET_LENGTH } from "@tmcontrolpanel/shared";
import { timingSafeEqual } from "node:crypto";
import "server-only";
import config from "./config";

// The panel token the GBX service sends; routes behind it are off unless a strong token is set
export function internalTokenConfigured(): boolean {
  return config.CODRIVER.INTERNAL_TOKEN.length >= MIN_SECRET_LENGTH;
}

export function validInternalToken(header: string | null): boolean {
  const token = config.CODRIVER.INTERNAL_TOKEN;
  const [scheme, value] = (header ?? "").split(" ");
  if (scheme !== "Bearer" || !value) return false;
  const left = Buffer.from(value);
  const right = Buffer.from(token);
  return left.length === right.length && timingSafeEqual(left, right);
}
