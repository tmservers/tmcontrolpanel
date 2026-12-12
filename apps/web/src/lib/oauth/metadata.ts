import { API_KEY_SCOPES } from "@tmcontrolpanel/shared";
import { isUserTokenScope } from "./scopes";

export const OAUTH_METADATA_PATH = "/.well-known/oauth-authorization-server";

// RFC 8414 document; clients are public (PKCE, no secret)
export function oauthMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: API_KEY_SCOPES.filter(isUserTokenScope),
  };
}
