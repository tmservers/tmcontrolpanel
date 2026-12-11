"use client";

import Timeline, { TimelineItem } from "@/components/steps/timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { useCloudProvisioning } from "@/hooks/use-cloud-queries";
import { generatePath, getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import type { CloudProvisioningStage } from "@/services/cloud/stacks";
import { IconArrowNarrowRight, IconRefresh } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

// Index of the timeline step in progress for each stage
const ACTIVE_STEP: Record<CloudProvisioningStage, number> = {
  booting: 0,
  creating: 1,
  installing: 1,
  failed: 1,
  connected: 3,
};

export default function ProgressStep({
  projectId,
  serverId,
  panelServerId,
  panelServerError,
  onSetUp,
  onRetry,
  onClose,
}: {
  projectId: string;
  serverId: string;
  panelServerId?: string;
  panelServerError?: string;
  onSetUp: () => void;
  onRetry: () => void;
  onClose?: () => void;
}) {
  const { data, error } = useCloudProvisioning(
    projectId,
    serverId,
    panelServerId,
  );
  const stage = data?.stage;
  const failed = stage === "failed";
  const connected = stage === "connected";
  const active = stage ? ACTIVE_STEP[stage] : 0;

  const logRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [data?.log]);

  const state = (index: number): TimelineItem["state"] => {
    if (index < active) return "done";
    if (index > active) return "pending";
    return failed ? "warning" : "active";
  };

  const items: TimelineItem[] = [
    { label: "Connecting over SSH", state: state(0) },
    {
      label: failed ? "Installation failed" : "Installing dedicated server",
      sub: failed
        ? undefined
        : "About 5 minutes: Docker and the Trackmania image are installed",
      state: state(1),
    },
    {
      label: panelServerId ? "Connected to the panel" : "Setup finished",
      state: state(2),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Timeline items={items} />

      {panelServerError && (
        <p role="alert" className="text-sm break-words text-destructive">
          The panel server wasn&apos;t fully set up: {panelServerError}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Failed to get the setup status: {getErrorMessage(error)}
        </p>
      )}

      {data?.log && (
        <pre
          ref={logRef}
          tabIndex={0}
          aria-label="Setup log"
          className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 text-xs whitespace-pre-wrap break-all"
        >
          {data.log}
        </pre>
      )}

      {!failed && !connected && (
        <p className="text-sm text-muted-foreground">
          {stage === "creating"
            ? "Setup hasn't started on this machine."
            : "You can close this window. Installation continues on the machine."}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        {stage === "creating" && (
          <Button type="button" onClick={onSetUp}>
            Set up
          </Button>
        )}
        {failed && (
          <Button type="button" onClick={onRetry}>
            <IconRefresh />
            Retry
          </Button>
        )}
        {connected && panelServerId && (
          // Button asChild renders nothing: it maps children into an array, which Slot rejects
          <Link
            href={generatePath(routes.servers.live, { id: panelServerId })}
            onClick={onClose}
            className={buttonVariants()}
          >
            Open server
            <IconArrowNarrowRight />
          </Link>
        )}
      </div>
    </div>
  );
}
