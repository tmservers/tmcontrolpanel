import { logAudit } from "@/actions/database/server-only/audit-logs";
import { parseIdList } from "@/lib/api-keys/authenticate";
import { generateApiKeyToken, hashApiKeyToken } from "@/lib/api-keys/token";
import { getClient } from "@/lib/dbclient";
import { type ApiKeyScope, parseApiKeyScopes } from "@tmcontrolpanel/shared";
import { randomBytes, randomUUID } from "node:crypto";
import "server-only";
import { getOAuthClient } from "./clients";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_MS,
  REFRESH_TOKEN_PREFIX,
  REFRESH_TOKEN_TTL_MS,
} from "./constants";
import { OAuthError } from "./errors";
import { safeEqual, verifyPkce } from "./pkce";
import { isUserTokenScope } from "./scopes";

export interface OAuthRestrictions {
  serverIds: string[] | null;
  groupIds: string[] | null;
  projectIds: string[] | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const invalidGrant = (description = "The grant is invalid or has expired") =>
  new OAuthError("invalid_grant", description);

function newRefreshToken() {
  const token = REFRESH_TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return { token, hash: hashApiKeyToken(token) };
}

// Stores a single-use code for an approved request and returns the plain code once
export async function createAuthorizationCode(input: {
  userId: string;
  clientId: string;
  redirectUri: string;
  scopes: ApiKeyScope[];
  restrictions: OAuthRestrictions;
  label: string | null;
  codeChallenge: string;
  now?: Date;
}): Promise<string> {
  const now = input.now ?? new Date();
  const code = randomBytes(32).toString("base64url");
  const db = getClient();
  await db.oAuthAuthCodes.create({
    data: {
      hash: hashApiKeyToken(code),
      userId: input.userId,
      clientId: input.clientId,
      redirectUri: input.redirectUri,
      scopes: input.scopes,
      restrictServerIds: input.restrictions.serverIds ?? undefined,
      restrictGroupIds: input.restrictions.groupIds ?? undefined,
      restrictProjectIds: input.restrictions.projectIds ?? undefined,
      label: input.label,
      codeChallenge: input.codeChallenge,
      expiresAt: new Date(now.getTime() + AUTH_CODE_TTL_MS),
    },
  });
  // Housekeeping so abandoned codes do not pile up
  await db.oAuthAuthCodes.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
  });
  return code;
}

// Revokes a grant, every access token it issued, its refresh tokens and the webhooks it created
export async function revokeGrantById(
  grantId: string,
  now = new Date(),
): Promise<void> {
  const db = getClient();
  // Only live webhooks of exactly this grant; another grant of the same client keeps its own
  const hooks = await db.webhooks.findMany({
    where: { grantId, deletedAt: null },
    select: { id: true, name: true, serverId: true, groupId: true },
  });
  await db.$transaction([
    db.oAuthGrants.updateMany({
      where: { id: grantId, revokedAt: null },
      data: { revokedAt: now },
    }),
    db.apiKeys.updateMany({
      where: { grantId, revokedAt: null },
      data: { revokedAt: now },
    }),
    db.oAuthRefreshTokens.updateMany({
      where: { grantId, usedAt: null },
      data: { usedAt: now },
    }),
    db.webhooks.updateMany({
      where: { grantId, deletedAt: null },
      data: { deletedAt: now, enabled: false },
    }),
  ]);
  // The revocation already happened; a failed audit write must not undo or hide it
  for (const hook of hooks) {
    const targetId = hook.serverId ?? hook.groupId;
    if (!targetId) continue;
    try {
      await logAudit(
        null,
        targetId,
        `${hook.serverId ? "server" : "group"}.webhooks.delete`,
        {
          id: hook.id,
          name: hook.name,
          reason: "OAuth grant revoked",
          grantId,
        },
      );
    } catch {
      // Best effort
    }
  }
}

// Access token row and refresh token for a grant; the DB operations are returned for one transaction
function issueTokens(
  grant: {
    id: string;
    userId: string;
    clientId: string;
    clientName: string;
    scopes: ApiKeyScope[];
    restrictions: OAuthRestrictions;
    label: string | null;
  },
  now: Date,
) {
  const db = getClient();
  const access = generateApiKeyToken();
  const refresh = newRefreshToken();
  const accessRow = db.apiKeys.create({
    data: {
      name: grant.clientName,
      prefix: access.prefix,
      hash: access.hash,
      scopes: grant.scopes,
      userId: grant.userId,
      createdById: grant.userId,
      clientId: grant.clientId,
      grantId: grant.id,
      label: grant.label,
      restrictServerIds: grant.restrictions.serverIds ?? undefined,
      restrictGroupIds: grant.restrictions.groupIds ?? undefined,
      restrictProjectIds: grant.restrictions.projectIds ?? undefined,
      expiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000),
    },
    select: { id: true },
  });
  const refreshRow = db.oAuthRefreshTokens.create({
    data: {
      hash: refresh.hash,
      grantId: grant.id,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
    },
    select: { id: true },
  });
  const response: TokenResponse = {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refresh.token,
    scope: grant.scopes.join(" "),
  };
  return { operations: [accessRow, refreshRow] as const, response };
}

// Trades a code for tokens. The code is consumed before anything else is checked, so a failed
// attempt can never be retried with the same code.
export async function exchangeAuthorizationCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  now?: Date;
}): Promise<TokenResponse> {
  const now = input.now ?? new Date();
  const db = getClient();
  const code = await db.oAuthAuthCodes.findUnique({
    where: { hash: hashApiKeyToken(input.code) },
  });
  if (!code) throw invalidGrant();

  if (code.usedAt) {
    // A replayed code means it leaked; whatever it produced is revoked
    if (code.grantId) await revokeGrantById(code.grantId, now);
    throw invalidGrant("The authorization code was already used");
  }
  const claimed = await db.oAuthAuthCodes.updateMany({
    where: { id: code.id, usedAt: null },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) {
    // Lost a race with a concurrent exchange of the same code
    throw invalidGrant("The authorization code was already used");
  }

  if (code.expiresAt <= now) throw invalidGrant();
  const client = getOAuthClient(code.clientId);
  if (
    !client ||
    !safeEqual(code.clientId, input.clientId) ||
    !safeEqual(code.redirectUri, input.redirectUri) ||
    !client.redirectUris.includes(code.redirectUri)
  ) {
    throw invalidGrant("The client or redirect_uri does not match");
  }
  if (!verifyPkce(input.codeVerifier, code.codeChallenge)) {
    throw invalidGrant("The code_verifier does not match the challenge");
  }

  const user = await db.users.findFirst({
    where: { id: code.userId, deletedAt: null },
    select: { id: true },
  });
  if (!user) throw invalidGrant();

  const grantId = randomUUID();
  // Never more than the user approved, and only scopes a user token may carry
  const scopes = parseApiKeyScopes(code.scopes).filter(isUserTokenScope);
  const restrictions: OAuthRestrictions = {
    serverIds: parseIdList(code.restrictServerIds),
    groupIds: parseIdList(code.restrictGroupIds),
    projectIds: parseIdList(code.restrictProjectIds),
  };
  const tokens = issueTokens(
    {
      id: grantId,
      userId: code.userId,
      clientId: code.clientId,
      clientName: client.name,
      scopes,
      restrictions,
      label: code.label,
    },
    now,
  );

  await db.$transaction([
    db.oAuthGrants.create({
      data: {
        id: grantId,
        userId: code.userId,
        clientId: code.clientId,
        scopes,
        restrictServerIds: restrictions.serverIds ?? undefined,
        restrictGroupIds: restrictions.groupIds ?? undefined,
        restrictProjectIds: restrictions.projectIds ?? undefined,
        label: code.label,
      },
      select: { id: true },
    }),
    db.oAuthAuthCodes.update({
      where: { id: code.id },
      data: { grantId },
      select: { id: true },
    }),
    ...tokens.operations,
  ]);
  return tokens.response;
}

// Rotates a refresh token. Presenting one that was already rotated revokes the whole grant.
export async function refreshAccessToken(input: {
  refreshToken: string;
  clientId: string;
  now?: Date;
}): Promise<TokenResponse> {
  const now = input.now ?? new Date();
  const db = getClient();
  const stored = await db.oAuthRefreshTokens.findUnique({
    where: { hash: hashApiKeyToken(input.refreshToken) },
    include: {
      grant: { include: { user: { select: { deletedAt: true } } } },
    },
  });
  if (!stored) throw invalidGrant();
  const grant = stored.grant;
  if (!safeEqual(grant.clientId, input.clientId)) throw invalidGrant();
  if (grant.revokedAt) throw invalidGrant("The grant has been revoked");

  if (stored.usedAt) {
    await revokeGrantById(grant.id, now);
    throw invalidGrant("The refresh token was already used");
  }
  const claimed = await db.oAuthRefreshTokens.updateMany({
    where: { id: stored.id, usedAt: null },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) {
    await revokeGrantById(grant.id, now);
    throw invalidGrant("The refresh token was already used");
  }

  const client = getOAuthClient(grant.clientId);
  if (stored.expiresAt <= now || !client || grant.user.deletedAt) {
    throw invalidGrant();
  }

  const scopes = parseApiKeyScopes(grant.scopes).filter(isUserTokenScope);
  const tokens = issueTokens(
    {
      id: grant.id,
      userId: grant.userId,
      clientId: grant.clientId,
      clientName: client.name,
      scopes,
      restrictions: {
        serverIds: parseIdList(grant.restrictServerIds),
        groupIds: parseIdList(grant.restrictGroupIds),
        projectIds: parseIdList(grant.restrictProjectIds),
      },
      label: grant.label,
    },
    now,
  );
  await db.$transaction([
    db.oAuthGrants.update({
      where: { id: grant.id },
      data: { lastUsedAt: now },
      select: { id: true },
    }),
    ...tokens.operations,
  ]);
  return tokens.response;
}

// RFC 7009: an access or refresh token of this client ends its whole grant. Unknown tokens
// are ignored so the endpoint reveals nothing.
export async function revokeToken(input: {
  token: string;
  clientId: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  const db = getClient();
  const hash = hashApiKeyToken(input.token);
  const [refresh, access] = await Promise.all([
    db.oAuthRefreshTokens.findUnique({
      where: { hash },
      select: { grant: { select: { id: true, clientId: true } } },
    }),
    db.apiKeys.findUnique({
      where: { hash },
      select: { grantId: true, clientId: true },
    }),
  ]);
  const grantId = refresh?.grant.id ?? access?.grantId;
  const clientId = refresh?.grant.clientId ?? access?.clientId;
  if (!grantId || !clientId || !safeEqual(clientId, input.clientId)) return;
  await revokeGrantById(grantId, now);
}
