import { OAuthError } from "@/lib/oauth/errors";
import {
  formValue,
  oauthEndpoint,
  oauthJson,
  readForm,
  requireFormValue,
} from "@/lib/oauth/http";
import { isValidCodeVerifier } from "@/lib/oauth/pkce";
import {
  exchangeAuthorizationCode,
  refreshAccessToken,
} from "@/lib/oauth/service";
import { NextRequest } from "next/server";

export function POST(req: NextRequest) {
  return oauthEndpoint("token", req, async () => {
    const form = await readForm(req);
    const grantType = requireFormValue(form, "grant_type");
    const clientId = requireFormValue(form, "client_id");

    if (grantType === "authorization_code") {
      const verifier = requireFormValue(form, "code_verifier");
      if (!isValidCodeVerifier(verifier)) {
        throw new OAuthError("invalid_grant", "The code_verifier is invalid");
      }
      return oauthJson(
        await exchangeAuthorizationCode({
          code: requireFormValue(form, "code"),
          clientId,
          redirectUri: requireFormValue(form, "redirect_uri"),
          codeVerifier: verifier,
        }),
      );
    }
    if (grantType === "refresh_token") {
      // A scope parameter could only narrow the grant; reject it instead of ignoring it
      if (formValue(form, "scope")) {
        throw new OAuthError(
          "invalid_scope",
          "Refreshing cannot change the scope",
        );
      }
      return oauthJson(
        await refreshAccessToken({
          refreshToken: requireFormValue(form, "refresh_token"),
          clientId,
        }),
      );
    }
    throw new OAuthError(
      "unsupported_grant_type",
      "Use authorization_code or refresh_token",
    );
  });
}
