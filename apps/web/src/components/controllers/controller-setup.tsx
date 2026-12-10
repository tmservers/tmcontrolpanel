"use client";

import { linkServerController } from "@/actions/controllers";
import Modal from "@/components/modals/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCloudServers } from "@/hooks/use-cloud-queries";
import { useControllerTargets } from "@/hooks/use-server-controller";
import { queryKeys } from "@/lib/api-client/query";
import { PROVIDER_LABELS } from "@/lib/cloud/types";
import {
  CONTROLLERS,
  type ControllerTarget,
  type ServerControllerInfo,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconLink, IconLoader2, IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import InstallControllerModal from "./install-controller-modal";

export default function ControllerSetup({
  serverId,
  info,
}: {
  serverId: string;
  info: ServerControllerInfo;
}) {
  const queryClient = useQueryClient();
  const [chosenProject, setChosenProject] = useState<string>();
  const [chosenMachine, setChosenMachine] = useState<string>();
  const [linking, setLinking] = useState<string | null>(null);

  const { suggestion, projects } = info;
  const projectId =
    chosenProject ??
    (suggestion && projects.some((p) => p.id === suggestion.projectId)
      ? suggestion.projectId
      : projects.length === 1
        ? projects[0].id
        : "");

  const machines = useCloudServers(projectId);
  const machineList = machines.data;
  const defaultMachine =
    (suggestion?.projectId === projectId
      ? machineList?.find((m) => m.id === suggestion.machineId)?.id
      : undefined) ??
    machineList?.find((m) => m.ipv4 && m.ipv4 === info.host)?.id;
  const machineId =
    chosenMachine && machineList?.some((m) => m.id === chosenMachine)
      ? chosenMachine
      : (defaultMachine ?? "");

  const targets = useControllerTargets(serverId, projectId, machineId);

  async function link(target: ControllerTarget) {
    if (!target.controller) return;
    setLinking(target.controller.container);
    try {
      const { error } = await linkServerController(serverId, {
        projectId,
        machineId,
        container: target.controller.container,
      });
      if (error) throw new ServerError(error, "LinkControllerError");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
      toast.success("Controller linked");
    } catch (error) {
      toast.error("Failed to link the controller", {
        description: getErrorMessage(error),
      });
    } finally {
      setLinking(null);
    }
  }

  if (projects.length === 0) {
    return (
      <Card className="gap-2 p-4 sm:p-6">
        <h2 className="text-base font-semibold">No controller linked</h2>
        <p className="text-sm text-muted-foreground">
          Managing a controller needs admin rights on a cloud project that holds
          the machine this server runs on. Ask an admin to give you those
          rights.
        </p>
      </Card>
    );
  }

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">No controller linked</h2>
        <p className="text-sm text-muted-foreground">
          The panel can manage a controller that runs in Docker on a machine
          from a cloud project. Pick the machine this server runs on, then link
          its controller or install one. A machine the panel didn&apos;t create
          can be added under Admin &gt; Cloud as an &quot;Own VPS&quot; project.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="controller-project">Cloud project</Label>
          <Select
            value={projectId}
            onValueChange={(value) => {
              setChosenProject(value);
              setChosenMachine(undefined);
            }}
          >
            <SelectTrigger id="controller-project" className="w-full">
              <SelectValue placeholder="Select a project" />
            </SelectTrigger>
            <SelectContent className="z-9999 max-w-[95vw]">
              {projects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.name} ({PROVIDER_LABELS[project.provider]})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="controller-machine">Machine</Label>
          <Select
            value={machineId}
            onValueChange={setChosenMachine}
            disabled={!projectId || !machineList?.length}
          >
            <SelectTrigger id="controller-machine" className="w-full">
              <SelectValue
                placeholder={
                  machines.isLoading
                    ? "Loading machines..."
                    : "Select a machine"
                }
              />
            </SelectTrigger>
            <SelectContent className="z-9999 max-w-[95vw]">
              {machineList?.map((machine) => (
                <SelectItem key={machine.id} value={machine.id}>
                  {machine.name}
                  {machine.ipv4 ? ` (${machine.ipv4})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {machines.error && (
        <QueryError
          message={`Failed to load machines: ${getErrorMessage(machines.error)}`}
          onRetry={() => machines.refetch()}
        />
      )}
      {machineList && machineList.length === 0 && (
        <p className="text-sm text-muted-foreground">
          This project has no machines.
        </p>
      )}

      {machineId && (
        <section aria-label="Trackmania servers on this machine">
          <h3 className="mb-2 text-sm font-medium">
            Trackmania servers on this machine
          </h3>
          {targets.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : targets.error ? (
            <QueryError
              message={`Failed to load servers: ${getErrorMessage(targets.error)}`}
              onRetry={() => targets.refetch()}
            />
          ) : targets.data?.length ? (
            <ul className="flex flex-col gap-3">
              {targets.data.map((target, index) => (
                <TargetRow
                  key={target.stack ?? `target-${index}`}
                  target={target}
                  isThisServer={
                    target.xmlrpcPort === info.port &&
                    machineList?.find((m) => m.id === machineId)?.ipv4 ===
                      info.host
                  }
                  linking={linking}
                  onLink={() => link(target)}
                  install={{
                    serverId,
                    projectId,
                    machineId,
                    serverNumber: target.serverNumber,
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No Trackmania servers or controllers found on this machine.
            </p>
          )}
        </section>
      )}
    </Card>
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
  install: {
    serverId: string;
    projectId: string;
    machineId: string;
    serverNumber: number | null;
  };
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
      ) : install.serverNumber !== null ? (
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
                serverNumber: install.serverNumber,
                replacing: false,
              }}
            />
          </Modal>
        </>
      ) : null}
    </li>
  );
}

function QueryError({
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
