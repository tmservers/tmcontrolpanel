import {
  oauthEndpoint,
  oauthJson,
  readForm,
  requireFormValue,
} from "@/lib/oauth/http";
import { revokeToken } from "@/lib/oauth/service";
import { NextRequest } from "next/server";

export function POST(req: NextRequest) {
  return oauthEndpoint("revoke", req, async () => {
    const form = await readForm(req);
    await revokeToken({
      token: requireFormValue(form, "token"),
      clientId: requireFormValue(form, "client_id"),
    });
    return oauthJson({});
  });
}
