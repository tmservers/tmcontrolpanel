"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertWithinReach } from "@/lib/api-keys/restrictions";
import { getClient } from "@/lib/dbclient";
import {
  redirectWith,
  resolveAuthorizeRequest,
} from "@/lib/oauth/authorize-request";
import { createAuthorizationCode, revokeGrantById } from "@/lib/oauth/service";
import { hasPermissionSync } from "@/lib/utils";
import { ServerError, ServerResponse } from "@/types/responses";
import { z } from "zod";
import { logAudit } from "./database/server-only/audit-logs";

const resourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const MAX_RESTRICTIONS = 100;

const decisionSchema = z.object({
  // The query string of the authorize page; everything in it is validated again here
  params: z.record(z.string(), z.string()),
  decision: z.enum(["approve", "deny"]),
  scopes: z.array(z.string()).max(100).default([]),
  serverIds: z.array(resourceId).max(MAX_RESTRICTIONS).default([]),
  groupIds: z.array(resourceId).max(MAX_RESTRICTIONS).default([]),
});

export type OAuthDecisionInput = z.input<typeof decisionSchema>;

// Finishes the consent screen: returns the client's redirect URL with a code or an error
export async function decideOAuthAuthorization(
  input: OAuthDecisionInput,
): Promise<ServerResponse<{ redirectUrl: string }>> {
  return doServerActionWithAuth([], async (session) => {
    const parsed = decisionSchema.safeParse(input);
    if (!parsed.success) {
      throw new ServerError("Invalid request", "ValidationError");
    }
    const values = parsed.data;
    const resolved = resolveAuthorizeRequest(values.params);
    if (resolved.type !== "ok") {
      throw new ServerError("Invalid authorization request", "ValidationError");
    }
    const { request } = resolved;

    if (values.decision === "deny") {
      return {
        redirectUrl: redirectWith(request.redirectUri, {
          error: "access_denied",
          state: request.state,
        }),
      };
    }

    // The user may narrow what the client asked for, never widen it
    const granted = [...new Set(values.scopes)];
    if (
      granted.length === 0 ||
      !granted.every((s) => request.scopes.some((r) => r === s))
    ) {
      throw new ServerError("Invalid scopes", "ValidationError");
    }
    const scopes = request.scopes.filter((s) => granted.includes(s));

    const serverIds = [...new Set(values.serverIds)];
    const groupIds = [...new Set(values.groupIds)];
    const actor = actorFromSession(session);
    await assertWithinReach(actor.login, serverIds, groupIds);

    const code = await createAuthorizationCode({
      userId: session.user.id,
      clientId: request.client.id,
      redirectUri: request.redirectUri,
      scopes,
      restrictions: {
        serverIds: serverIds.length > 0 ? serverIds : null,
        groupIds: groupIds.length > 0 ? groupIds : null,
        projectIds: null,
      },
      label: request.label,
      codeChallenge: request.codeChallenge,
    });
    await logAudit(session.user.id, session.user.id, "user.oauth.authorize", {
      clientId: request.client.id,
      scopes,
      serverIds,
      groupIds,
    });

    return {
      redirectUrl: redirectWith(request.redirectUri, {
        code,
        state: request.state,
      }),
    };
  });
}

// Owners revoke their own grants; holders of api-keys:revoke can revoke anyone's
export async function revokeOAuthGrant(id: string): Promise<ServerResponse> {
  return doServerActionWithAuth([], async (session) => {
    const grantId = resourceId.parse(id);
    const grant = await getClient().oAuthGrants.findFirst({
      where: { id: grantId },
      select: { id: true, userId: true, clientId: true, revokedAt: true },
    });
    if (!grant) throw new ServerError("Grant not found", "NotFound");
    if (
      grant.userId !== session.user.id &&
      !hasPermissionSync(session, ["api-keys:revoke"])
    ) {
      throw new ServerError("Unauthorized", "Unauthorized");
    }
    if (grant.revokedAt) return;

    await revokeGrantById(grant.id);
    await logAudit(session.user.id, grant.userId, "user.oauth.revoke", {
      grantId: grant.id,
      clientId: grant.clientId,
    });
  });
}
