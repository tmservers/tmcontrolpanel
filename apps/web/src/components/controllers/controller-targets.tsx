"use client";

import Modal from "@/components/modals/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CONTROLLERS,
  type ControllerTarget,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { IconLink, IconLoader2, IconPlus } from "@tabler/icons-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import InstallControllerModal from "./install-controller-modal";

export interface InstallTarget {
  serverId: string;
  projectId: string;
  machineId: string;
}

// Shared by the cloud and SSH tabs
export function TargetList({
  query,
  isThisServer,
  linking,
  onLink,
  install,
  emptyText,
  errorExtra,
}: {
  query: UseQueryResult<ControllerTarget[]>;
  isThisServer: (target: ControllerTarget) => boolean;
  linking: string | null;
  onLink: (target: ControllerTarget) => void;
  // Omit where installing isn't possible (machines outside a cloud project)
  install?: InstallTarget;
  emptyText: string;
  errorExtra?: ReactNode;
}) {
  if (query.isLoading) return <Skeleton className="h-20 w-full" />;
  if (query.error) {
    return (
      <div className="flex flex-col gap-4">
        <QueryError
          message={`Failed to load servers: ${getErrorMessage(query.error)}`}
          onRetry={() => query.refetch()}
        />
        {errorExtra}
      </div>
    );
  }
  if (!query.data?.length) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {query.data.map((target, index) => (
        <TargetRow
          key={target.stack ?? `target-${index}`}
          target={target}
          isThisServer={isThisServer(target)}
          linking={linking}
          onLink={() => onLink(target)}
          install={install}
        />
      ))}
    </ul>
  );
}

function TargetRow({
  target,
  isThisServer,
  linking,
  onLink,
  install,
}: {
  target: ControllerTarget;
  isThisServer: boolean;
  linking: string | null;
  onLink: () => void;
  install?: InstallTarget;
}) {
  const [isInstallOpen, setIsInstallOpen] = useState(false);
  const { controller } = target;
  const isLinking = !!controller && linking === controller.container;

  return (
    <li className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
      <dl className="grid min-w-0 grow grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <div className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">Stack</dt>
          <dd className="flex flex-wrap items-center gap-1.5 break-words">
            {target.stack ?? "Stand-alone"}
            {isThisServer && <Badge variant="outline">This server</Badge>}
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-xs text-muted-foreground">XML-RPC port</dt>
          <dd className="tabular-nums">{target.xmlrpcPort ?? "Unknown"}</dd>
        </div>
        <div className="flex min-w-0 flex-col items-start">
          <dt className="text-xs text-muted-foreground">Controller</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {controller ? (
              <>
                {CONTROLLERS[controller.type].label}
                <Badge variant={controller.running ? "default" : "secondary"}>
                  {controller.running ? "Running" : "Not running"}
                </Badge>
              </>
            ) : (
              "None"
            )}
          </dd>
        </div>
      </dl>

      {controller ? (
        <Button
          type="button"
          size="sm"
          disabled={linking !== null}
          onClick={onLink}
        >
          {isLinking ? <IconLoader2 className="animate-spin" /> : <IconLink />}
          {isLinking ? "Linking..." : "Link"}
        </Button>
      ) : install && target.serverNumber !== null ? (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsInstallOpen(true)}
          >
            <IconPlus />
            Install a controller
          </Button>
          <Modal
            isOpen={isInstallOpen}
            setIsOpen={setIsInstallOpen}
            closeOnBackdropClick={false}
          >
            <InstallControllerModal
              data={{
                ...install,
                serverNumber: target.serverNumber,
                replacing: false,
              }}
            />
          </Modal>
        </>
      ) : null}
    </li>
  );
}

export function QueryError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm break-words text-destructive">
        {message}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
