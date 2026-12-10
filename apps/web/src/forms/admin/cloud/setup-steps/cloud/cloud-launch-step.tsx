"use client";

import Timeline, { TimelineItem } from "@/components/steps/timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { useCloudProvisioning } from "@/hooks/use-cloud-queries";
import { generatePath, getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import type { CloudProvisioningStage } from "@/services/cloud/stacks";
import { IconArrowNarrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const SLOW_AFTER_MS = 15 * 60 * 1000;

// Index of the timeline step in progress for each stage
const ACTIVE_STEP: Record<CloudProvisioningStage, number> = {
  creating: 0,
  booting: 1,
  installing: 2,
  connected: 4,
  failed: -1,
};

export type LaunchedCloudServer = {
  serverId: string;
  name: string;
  panelServerId?: string;
  panelServerError?: string;
  // Set when the server was added to a machine that already existed
  machineName?: string;
};

export default function CloudLaunchStep({
  projectId,
  server,
  onClose,
}: {
  projectId: string;
  server: LaunchedCloudServer;
  onClose?: () => void;
}) {
  const { data, error, isFetching, refetch } = useCloudProvisioning(
    projectId,
    server.serverId,
    server.panelServerId,
  );
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timeout);
  }, []);

  const stage = data?.stage;
  const connected = stage === "connected";
  const failed = stage === "failed";
  // With an IP known, a null connection state means no panel server points at this machine
  const unlinked =
    !server.panelServerId || (!!data?.ip && data.panelConnected === null);
  const warn = failed || (slow && !connected);
  // An existing machine is already created and booted
  const active = stage ? ACTIVE_STEP[stage] : server.machineName ? 2 : 0;

  const state = (index: number): TimelineItem["state"] => {
    // The server exists as soon as this step opens, even if its state went bad
    if (failed) return index === 0 ? "done" : "pending";
    if (index < active) return "done";
    // Without a panel server nothing can report that the install finished
    if (index === 2 && unlinked) return "pending";
    return index === active ? "active" : "pending";
  };

  const items: TimelineItem[] = [
    {
      label: server.machineName
        ? `Added to ${server.machineName}`
        : "Creating machine",
      sub: data
        ? [data.serverType, data.ip].filter(Boolean).join(" · ")
        : undefined,
      state: state(0),
    },
    { label: server.machineName ? "Booted" : "Booting", state: state(1) },
    {
      label: "Installing dedicated server",
      sub: server.machineName
        ? undefined
        : "About 5 minutes: Docker and the Trackmania image are installed",
      state: state(2),
    },
    unlinked
      ? {
          label: "Panel server not linked",
          sub: server.panelServerError
            ? undefined
            : "The panel can't follow the connection for this machine.",
          state: "warning",
        }
      : { label: "Connected to the panel", state: state(3) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Timeline items={items} />

      {server.panelServerError && (
        <p role="alert" className="text-sm break-words text-destructive">
          The panel server wasn&apos;t fully set up: {server.panelServerError}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Failed to get the server status: {getErrorMessage(error)}
        </p>
      )}

      {(warn || error) && (
        <div className="flex flex-col gap-2 rounded-md border border-yellow-500/50 bg-yellow-500/10 p-3 text-sm">
          {warn && (
            <p role="status">
              {failed && data?.log
                ? "The setup script failed on the machine. The end of its log is below."
                : failed
                  ? "The provider reports a problem with this server. Check the server in your provider\u2019s console."
                  : "This is taking longer than expected. Check the server in your provider\u2019s console."}{" "}
              <Link
                href={generatePath(routes.admin.cloudProject, {
                  id: projectId,
                })}
                onClick={onClose}
                className="text-primary-text underline underline-offset-4"
              >
                Open the cloud project
              </Link>
              .
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            disabled={isFetching}
            onClick={() => refetch()}
          >
            Check again
          </Button>
        </div>
      )}

      {warn && data?.log && (
        <pre
          tabIndex={0}
          aria-label="Setup log"
          className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 text-xs whitespace-pre-wrap break-all"
        >
          {data.log}
        </pre>
      )}

      <p className="text-sm text-muted-foreground">
        You can close this window. Installation continues on the server.
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        {server.panelServerId && (
          <>
            {connected ? (
              // Button asChild renders nothing: it maps children into an array, which Slot rejects
              <Link
                href={generatePath(routes.servers.live, {
                  id: server.panelServerId,
                })}
                onClick={onClose}
                className={buttonVariants()}
              >
                Open server
                <IconArrowNarrowRight />
              </Link>
            ) : (
              <Hint label="Available once the server has connected" wrap>
                <Button type="button" disabled>
                  Open server
                  <IconArrowNarrowRight />
                </Button>
              </Hint>
            )}
          </>
        )}
      </div>
    </div>
  );
}
