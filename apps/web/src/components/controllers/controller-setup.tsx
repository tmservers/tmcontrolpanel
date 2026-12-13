"use client";

import { linkServerController } from "@/actions/controllers";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCloudServers } from "@/hooks/use-cloud-queries";
import { useControllerTargets } from "@/hooks/use-server-controller";
import { queryKeys } from "@/lib/api-client/query";
import { PROVIDER_LABELS } from "@/lib/cloud/types";
import {
  type ControllerMachineRef,
  type ControllerTarget,
  type ServerControllerInfo,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { QueryError, TargetList } from "./controller-targets";
import SshMachinePanel from "./ssh-machine-panel";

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
  const [chosenTab, setChosenTab] = useState<string>();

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

  const cloudRef: ControllerMachineRef =
    projectId && machineId ? { projectId, machineId } : null;
  // Keep the query off until a project and machine are picked
  const cloudTargets = useControllerTargets(serverId, cloudRef, !!cloudRef);

  const hasProjects = projects.length > 0;
  const defaultTab = info.machine
    ? "ssh"
    : suggestion || hasProjects
      ? "cloud"
      : "ssh";
  const tab = chosenTab ?? defaultTab;

  async function link(target: ControllerTarget, machine: ControllerMachineRef) {
    if (!target.controller) return;
    setLinking(target.controller.container);
    try {
      const { error } = await linkServerController(serverId, {
        machine,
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

  const ssh = (
    <SshMachinePanel
      serverId={serverId}
      info={info}
      linking={linking}
      onLink={(target) => link(target, null)}
    />
  );

  const cloud = (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Pick the machine this server runs on, then link its controller or
        install one. A machine the panel didn&apos;t create can be added under
        Admin &gt; Cloud as an &quot;Own VPS&quot; project.
      </p>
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

      {cloudRef && (
        <section aria-label="Trackmania servers on this machine">
          <h3 className="mb-2 text-sm font-medium">
            Trackmania servers on this machine
          </h3>
          <TargetList
            query={cloudTargets}
            isThisServer={(target) =>
              target.xmlrpcPort === info.port &&
              machineList?.find((m) => m.id === machineId)?.ipv4 === info.host
            }
            linking={linking}
            onLink={(target) => link(target, cloudRef)}
            install={{ serverId, ...cloudRef }}
            emptyText="No Trackmania servers or controllers found on this machine."
          />
        </section>
      )}
    </div>
  );

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">No controller linked</h2>
        <p className="text-sm text-muted-foreground">
          The panel manages a controller that runs in Docker on the machine this
          server runs on.
        </p>
      </div>

      {hasProjects ? (
        <Tabs value={tab} onValueChange={setChosenTab}>
          <TabsList className="w-full">
            <TabsTrigger value="cloud">Cloud project</TabsTrigger>
            <TabsTrigger value="ssh">Other machine</TabsTrigger>
          </TabsList>
          <TabsContent value="cloud" className="mt-4">
            {cloud}
          </TabsContent>
          <TabsContent value="ssh" className="mt-4">
            {ssh}
          </TabsContent>
        </Tabs>
      ) : (
        ssh
      )}
    </Card>
  );
}
