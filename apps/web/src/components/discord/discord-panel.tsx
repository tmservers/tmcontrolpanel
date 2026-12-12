"use client";

import { deleteWebhook } from "@/actions/database/webhooks";
import { revokeOAuthGrant } from "@/actions/oauth";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useGroupDiscord, useServerDiscord } from "@/hooks/use-discord";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getErrorMessage } from "@/lib/utils";
import type {
  DiscordGrantRow,
  DiscordIntegration,
} from "@/services/database/discord-integration";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import { IconBrandDiscord, IconWebhook } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";

function GrantCard({
  grant,
  onChanged,
}: {
  grant: DiscordGrantRow;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  async function revoke() {
    try {
      const { error } = await revokeOAuthGrant(grant.id);
      if (error) throw new ServerError(error, "RevokeOAuthGrantError");
      toast.success("Discord access revoked");
      onChanged();
    } catch (error) {
      toast.error("Failed to revoke access", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <IconBrandDiscord className="mt-0.5 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold">
            {grant.guildName ?? "Unnamed Discord server"}
          </h3>
          <p className="text-sm text-muted-foreground">
            Acts as {grant.user.nickName}
            {grant.limited ? " (limited to selected servers and groups)" : ""}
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
      {grant.canRevoke && (
        <>
          <Button variant="outline" onClick={() => setConfirming(true)}>
            Revoke
          </Button>
          <ConfirmModal
            isOpen={confirming}
            onClose={() => setConfirming(false)}
            onConfirm={() => void revoke()}
            title="Revoke Discord access"
            description={`The bot loses ${grant.user.nickName}'s access across the whole panel, not only here, and the user has to link again.`}
            confirmText="Revoke"
            cancelText="Cancel"
          />
        </>
      )}
    </Card>
  );
}

function WebhookCard({
  webhook,
  onChanged,
}: {
  webhook: WebhookRow;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    try {
      const { error } = await deleteWebhook(webhook.id);
      if (error) throw new ServerError(error, "DeleteWebhookError");
      toast.success("Webhook deleted");
      onChanged();
    } catch (error) {
      toast.error("Failed to delete webhook", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <IconWebhook className="mt-0.5 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold">{webhook.name}</h3>
          <p className="text-sm text-muted-foreground">
            Managed by Discord bot · {webhook.events.length} event
            {webhook.events.length === 1 ? "" : "s"}
            {webhook.enabled ? "" : " · disabled"}
          </p>
        </div>
      </div>
      <Button variant="outline" onClick={() => setConfirming(true)}>
        Delete
      </Button>
      <ConfirmModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void remove()}
        title="Delete webhook"
        description="The bot stops receiving these events here. It can register the webhook again later."
        confirmText="Delete"
        cancelText="Cancel"
      />
    </Card>
  );
}

function DiscordContent({
  data,
  onChanged,
}: {
  data: DiscordIntegration;
  onChanged: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Add the bot</h2>
        <p className="text-sm text-muted-foreground">
          Add the bot to your Discord server, then run{" "}
          <code className="rounded bg-muted px-1 py-0.5">
            /connect{" "}
            {typeof window === "undefined" ? "" : window.location.origin}
          </code>{" "}
          there to link it to this panel.
        </p>
        <div>
          {data.inviteUrl ? (
            <Button asChild>
              <a
                href={data.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IconBrandDiscord />
                Add to Discord
              </a>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              The invite link is not configured on this panel
              (DISCORD_BOT_APPLICATION_ID).
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Connected Discord servers</h2>
        {data.grants.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No Discord server can act here yet.
          </p>
        ) : (
          data.grants.map((grant) => (
            <GrantCard key={grant.id} grant={grant} onChanged={onChanged} />
          ))
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Webhooks</h2>
        {data.webhooks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The bot has not registered any webhooks here.
          </p>
        ) : (
          data.webhooks.map((webhook) => (
            <WebhookCard
              key={webhook.id}
              webhook={webhook}
              onChanged={onChanged}
            />
          ))
        )}
      </div>
    </div>
  );
}

function Loaded({ query }: { query: ReturnType<typeof useServerDiscord> }) {
  useQueryErrorToast(query.error, "Failed to fetch Discord integration");
  if (query.isPending) return <Spinner className="text-xs">Loading</Spinner>;
  if (query.error) {
    return (
      <span className="text-sm">
        Failed to load the Discord integration: {getErrorMessage(query.error)}
      </span>
    );
  }
  return (
    <DiscordContent data={query.data} onChanged={() => void query.refetch()} />
  );
}

export function ServerDiscord({ serverId }: { serverId: string }) {
  return <Loaded query={useServerDiscord(serverId)} />;
}

export function GroupDiscord({ groupId }: { groupId: string }) {
  return <Loaded query={useGroupDiscord(groupId)} />;
}
