"use client";

import { runCustomPreflight } from "@/actions/cloud/custom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { unwrap } from "@/lib/api-client/query";
import { preflightPassed, type PreflightStatus } from "@/lib/cloud/preflight";
import { getErrorMessage } from "@/lib/utils";
import {
  IconAlertTriangle,
  IconArrowNarrowRight,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconKey,
  IconRefresh,
} from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";

const STATUS: Record<
  PreflightStatus,
  { Icon: typeof IconKey; className: string; text: string }
> = {
  ok: {
    Icon: IconCircleCheckFilled,
    className: "text-green-600 dark:text-green-400",
    text: "Passed",
  },
  warn: {
    Icon: IconAlertTriangle,
    className: "text-amber-600 dark:text-amber-400",
    text: "Warning",
  },
  fail: {
    Icon: IconCircleXFilled,
    className: "text-destructive",
    text: "Failed",
  },
};

export default function PreflightStep({
  projectId,
  serverId,
  onShowKey,
  onContinue,
}: {
  projectId: string;
  serverId: string;
  onShowKey: () => void;
  onContinue: () => void;
}) {
  // A mutation, not a read: the first connection pins the machine's host key
  const {
    data,
    error,
    isPending: isFetching,
    mutate,
  } = useMutation({
    mutationFn: () =>
      unwrap(
        runCustomPreflight(projectId, serverId),
        "RunCustomPreflightError",
      ),
  });
  const refetch = () => mutate();

  // Check once when the step opens
  useEffect(() => {
    mutate();
  }, [mutate, projectId, serverId]);
  const passed = !!data && !error && preflightPassed(data);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {isFetching && (
        <div role="status" className="flex items-center gap-2 text-sm">
          <Spinner />
          Checking the machine...
        </div>
      )}
      {error && !isFetching && (
        <p role="alert" className="text-sm text-destructive">
          Failed to check the machine: {getErrorMessage(error)}
        </p>
      )}
      {data && !isFetching && (
        <ul className="flex flex-col divide-y rounded-md border">
          {data.map((check) => {
            const { Icon, className, text } = STATUS[check.status];
            return (
              <li key={check.id} className="flex items-start gap-2 p-2">
                <Icon aria-hidden className={`size-4 shrink-0 ${className}`} />
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {check.label}
                    <span className="sr-only">: {text}</span>
                  </p>
                  <p className="text-xs break-words text-muted-foreground">
                    {check.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="text-sm text-muted-foreground">
        <p>Open these ports in the machine&apos;s firewall:</p>
        <ul className="list-inside list-disc font-mono text-xs">
          <li>2350-2359 tcp and udp</li>
          <li>5000-5009 tcp</li>
          <li>3300-3309 tcp</li>
        </ul>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          className="sm:mr-auto"
          onClick={onShowKey}
        >
          <IconKey />
          Show SSH key
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isFetching}
          onClick={() => refetch()}
        >
          <IconRefresh />
          Run again
        </Button>
        <Button
          type="button"
          disabled={!passed || isFetching}
          onClick={onContinue}
        >
          Continue
          <IconArrowNarrowRight />
        </Button>
      </div>
    </div>
  );
}
