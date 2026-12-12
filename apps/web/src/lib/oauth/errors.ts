// RFC 6749 error response of the token and revocation endpoints
export class OAuthError extends Error {
  constructor(
    readonly code:
      | "invalid_request"
      | "invalid_client"
      | "invalid_grant"
      | "invalid_scope"
      | "unauthorized_client"
      | "unsupported_grant_type",
    description: string,
    readonly status = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}
