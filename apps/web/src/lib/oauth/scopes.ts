import { API_KEY_SCOPES, type ApiKeyScope } from "@tmcontrolpanel/shared";

// Scopes a user token may carry. Every scope qualifies today; narrow this when scopes
// become server- or group-key-only.
export const isUserTokenScope = (scope: ApiKeyScope) =>
  (API_KEY_SCOPES as readonly string[]).includes(scope);

// Parses a space-separated scope parameter; null when empty, unknown or not grantable
export function parseRequestedScopes(value: string): ApiKeyScope[] | null {
  const requested = [...new Set(value.split(/\s+/).filter(Boolean))];
  if (requested.length === 0) return null;
  const known = new Set<string>(API_KEY_SCOPES);
  const scopes: ApiKeyScope[] = [];
  for (const scope of requested) {
    if (!known.has(scope) || !isUserTokenScope(scope as ApiKeyScope)) {
      return null;
    }
    scopes.push(scope as ApiKeyScope);
  }
  return scopes;
}
