import type { ApiKeyPrincipal } from "@/lib/api-keys/authenticate";
import { ServerError } from "@/types/responses";
import "server-only";

const deny = (message: string) => new ServerError(message, "Unauthorized");

// Group endpoints: personal tokens, or a key of that very group; server keys never
export function requireGroupAccess(
  principal: ApiKeyPrincipal,
  groupId?: string,
): void {
  const { target } = principal;
  if (target.type === "server") {
    throw deny("Server keys cannot reach groups");
  }
  if (target.type === "group" && groupId && target.groupId !== groupId) {
    throw deny("This key cannot reach this group");
  }
}

// Creating or deleting groups and any server membership stay with people
export function requireUserToken(principal: ApiKeyPrincipal): void {
  if (principal.target.type !== "user") {
    throw deny("Only personal tokens can do this");
  }
}
