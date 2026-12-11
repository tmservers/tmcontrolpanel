"use client";

import { regenerateServerStatusPageSlug } from "@/actions/database/status-page";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import {
  IconClipboard,
  IconExternalLink,
  IconRefresh,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

const noSubscribe = () => () => {};

// The panel's own origin, empty during server rendering
const useOrigin = () =>
  useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );

function Snippet({
  label,
  text,
  copyMessage,
}: {
  label: string;
  text: string;
  copyMessage: string;
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(copyMessage);
    } catch {
      toast.error("Failed to copy text");
    }
  }

  // Long snippets truncate so the copy button stays visible
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex min-w-0 items-center gap-1 rounded-md bg-background pl-3">
        <code
          className="min-w-0 flex-1 truncate font-mono text-xs"
          title={text}
        >
          {text}
        </code>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={copy}
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          <IconClipboard />
        </Button>
      </div>
    </div>
  );
}

export function StatusPageShare({
  serverId,
  slug,
  enabled,
}: {
  serverId: string;
  slug: string | null;
  enabled: boolean;
}) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const origin = useOrigin();

  if (!slug) {
    return (
      <Card className="p-4 sm:p-6">
        <h2 className="text-sm font-medium">Share</h2>
        <p className="text-sm text-muted-foreground">
          Save to create the link.
        </p>
      </Card>
    );
  }

  const pageUrl = `${origin}/status/${slug}`;
  const embed = `<iframe src="${origin}/status/${slug}/embed" width="400" height="220" frameborder="0" title="Server status"></iframe>`;
  const badgeUrl = `${origin}/api/status/${slug}/badge.svg`;

  async function regenerate() {
    setPending(true);
    try {
      const { error } = await regenerateServerStatusPageSlug(serverId);
      if (error) throw new ServerError(error, "RegenerateStatusSlugError");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverStatusPage(serverId),
      });
      toast.success("Status page link regenerated");
    } catch (error) {
      toast.error("Failed to regenerate the link", {
        description: getErrorMessage(error),
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="text-sm font-medium">Share</h2>
      {!enabled && (
        <p className="text-sm text-muted-foreground">
          The page is disabled, so this link returns 404 until you enable it.
        </p>
      )}
      <Snippet label="Page URL" text={pageUrl} copyMessage="Page URL copied" />
      <p className="text-sm text-muted-foreground">
        Paste the page URL into Discord to show a live preview card.
      </p>
      <Snippet label="Embed" text={embed} copyMessage="Embed code copied" />
      <Snippet
        label="Badge image URL"
        text={badgeUrl}
        copyMessage="Badge URL copied"
      />
      <Snippet
        label="Badge (Markdown)"
        text={`[![Server status](${badgeUrl})](${pageUrl})`}
        copyMessage="Markdown copied"
      />
      <Snippet
        label="Badge (HTML)"
        text={`<a href="${pageUrl}"><img src="${badgeUrl}" alt="Server status"></a>`}
        copyMessage="HTML copied"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <a href={pageUrl} target="_blank" rel="noreferrer">
            <IconExternalLink />
            Open page
          </a>
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => setConfirmOpen(true)}
        >
          <IconRefresh />
          Regenerate link
        </Button>
      </div>
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={regenerate}
        title="Regenerate link"
        description="The old page link, embeds and badges stop working. Anyone using them needs the new link."
        confirmText="Regenerate"
        confirmIcon={<IconRefresh />}
        cancelText="Cancel"
      />
    </Card>
  );
}
