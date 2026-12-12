"use client";

import { revokeOAuthGrant } from "@/actions/oauth";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useOAuthGrants } from "@/hooks/use-api-keys";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import type { OAuthGrantRow } from "@/services/database/oauth-grants";
import { ServerError } from "@/types/responses";
import { IconPlugConnected } from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { toast } from "sonner";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function accessSummary({ restrictions }: OAuthGrantRow): string {
  const parts = [
    restrictions.serverIds && plural(restrictions.serverIds.length, "server"),
    restrictions.groupIds && plural(restrictions.groupIds.length, "group"),
    restrictions.projectIds &&
      plural(restrictions.projectIds.length, "project"),
  ].filter(Boolean);
  return parts.length > 0
    ? `Limited to ${parts.join(", ")}`
    : "Everything the account can reach";
}

function GrantCard({
  grant,
  onRevoked,
}: {
  grant: OAuthGrantRow;
  onRevoked: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  async function revoke() {
    try {
      const { error } = await revokeOAuthGrant(grant.id);
      if (error) throw new ServerError(error, "RevokeOAuthGrantError");
      toast.success("Access revoked");
      onRevoked();
    } catch (error) {
      toast.error("Failed to revoke access", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <IconPlugConnected className="mt-0.5 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold">
            {grant.clientName}
            {grant.label && (
              <span className="font-normal text-muted-foreground">
                {" "}
                ·{" "}
                {grant.clientId === "discord-bot"
                  ? `Discord server: ${grant.label}`
                  : grant.label}
              </span>
            )}
          </h3>
          {grant.user && (
            <p className="text-sm text-muted-foreground">
              Acts as {grant.user.nickName}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {accessSummary(grant)}
          </p>
          <div className="flex flex-wrap gap-1">
            {grant.scopes.map((scope) => (
              <Badge key={scope} variant="secondary" className="font-mono">
                {scope}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Connected {grant.createdAt.toLocaleDateString()} · Last used{" "}
            {grant.lastUsedAt ? grant.lastUsedAt.toLocaleString() : "never"}
          </p>
        </div>
      </div>
      <Button variant="outline" onClick={() => setConfirming(true)}>
        Revoke
      </Button>
      <ConfirmModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void revoke()}
        title="Revoke access"
        description={`${grant.clientName} loses access to the panel immediately. It has to ask for access again to reconnect.`}
        confirmText="Revoke"
        cancelText="Cancel"
      />
    </Card>
  );
}

// Apps authorized through OAuth; panel admins can also list and revoke everyone's
export default function OAuthGrants() {
  const { data: session } = useSession();
  const canSeeAll = hasPermissionSync(session ?? null, [
    "api-keys:view",
    "api-keys:revoke",
  ]);
  const [all, setAll] = useState(false);
  const query = useOAuthGrants(all && canSeeAll);
  useQueryErrorToast(query.error, "Failed to fetch connected apps");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Apps with access to your account</h3>
        {canSeeAll && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="oauth-grants-all"
              checked={all}
              onCheckedChange={(checked) => setAll(checked === true)}
            />
            <Label htmlFor="oauth-grants-all">Show all users</Label>
          </div>
        )}
      </div>
      {query.isPending ? (
        <Spinner className="text-xs">Loading connected apps</Spinner>
      ) : query.error ? (
        <span className="text-sm">
          Failed to load connected apps: {getErrorMessage(query.error)}
        </span>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No apps have been given access yet.
        </p>
      ) : (
        query.data.map((grant) => (
          <GrantCard
            key={grant.id}
            grant={grant}
            onRevoked={() => void query.refetch()}
          />
        ))
      )}
    </div>
  );
}
