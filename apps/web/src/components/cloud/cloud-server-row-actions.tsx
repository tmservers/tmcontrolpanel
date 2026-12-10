"use client";

import {
  cloudServerPower,
  deleteCloudServer,
  type CloudPowerAction,
} from "@/actions/cloud/servers";
import ConfirmModal from "@/components/modals/confirm-modal";
import Modal from "@/components/modals/modal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/hint";
import { queryKeys } from "@/lib/api-client/query";
import { listStacks } from "@/lib/cloud/stacks";
import type { CloudCapabilities, CloudServer } from "@/lib/cloud/types";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import type { ServerResponse } from "@/types/responses";
import { useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { useSession } from "next-auth/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import CloudPowerScheduleModal from "./cloud-power-schedule-modal";
import CloudServerMetricsModal from "./cloud-server-metrics";
import CloudStacksModal from "./cloud-stacks";
import CustomMachineModal from "./custom/custom-machine-modal";
import UnlinkMachineModal from "./custom/unlink-machine-modal";

type ConfirmAction = "off" | "reboot" | "delete";

const POWER_MESSAGES: Record<CloudPowerAction, [string, string]> = {
  on: ["Server is powering on", "Error powering on server"],
  off: ["Server is powering off", "Error powering off server"],
  reboot: ["Server is rebooting", "Error rebooting server"],
};

export default function CloudServerRowActions({
  projectId,
  server,
  capabilities,
}: {
  projectId: string;
  server: CloudServer;
  capabilities?: CloudCapabilities;
}) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [isMetricsOpen, setIsMetricsOpen] = useState(false);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isStacksOpen, setIsStacksOpen] = useState(false);
  const [setupStep, setSetupStep] = useState<"preflight" | "progress">();
  const [isUnlinkOpen, setIsUnlinkOpen] = useState(false);

  const canManage = hasPermissionSync(
    session,
    routePermissions.admin.cloud.servers.manage,
    projectId,
  );
  const canDelete = hasPermissionSync(
    session,
    routePermissions.admin.cloud.servers.delete,
    projectId,
  );

  // Own machines are set up over SSH and only ever unlinked
  const ownMachine = capabilities?.create === false;
  const stackCount = listStacks(server.name, server.tags).length;
  const canSetUp =
    capabilities?.provisioning === "ssh" &&
    hasPermissionSync(
      session,
      routePermissions.admin.cloud.servers.create,
      projectId,
    );

  const run = (
    action: () => Promise<ServerResponse>,
    success: string,
    failure: string,
  ) => {
    startTransition(async () => {
      try {
        const { error } = await action();
        if (error) throw new Error(error);
        toast.success(success);
        await queryClient.invalidateQueries({
          queryKey: queryKeys.cloud.servers(projectId),
        });
      } catch (error) {
        toast.error(failure, { description: getErrorMessage(error) });
      }
    });
  };

  const power = (action: CloudPowerAction) =>
    run(
      () => cloudServerPower(projectId, server.id, action),
      ...POWER_MESSAGES[action],
    );

  const confirmations = {
    off: {
      title: "Power off server",
      description: `Are you sure you want to power off ${server.name}? Trackmania servers on it will go offline.`,
      confirmText: "Power off",
      onConfirm: () => power("off"),
    },
    reboot: {
      title: "Reboot server",
      description: `Are you sure you want to reboot ${server.name}? Trackmania servers on it will be briefly offline.`,
      confirmText: "Reboot",
      onConfirm: () => power("reboot"),
    },
    delete: {
      title: "Delete server",
      description: `Are you sure you want to delete ${server.name}? The machine, its static IP and all Trackmania servers on it are removed permanently.`,
      confirmText: "Delete",
      onConfirm: () =>
        run(
          () => deleteCloudServer(projectId, server.id),
          "Server successfully deleted",
          "Error deleting server",
        ),
    },
  };

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Actions"
            delay={600}
            variant={"ghost"}
            className="h-8 w-8 p-0"
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {canSetUp && (
            <DropdownMenuItem
              onClick={() =>
                setSetupStep(stackCount ? "progress" : "preflight")
              }
            >
              {stackCount ? "Setup status" : "Set up"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="flex-col items-start gap-0"
            disabled={server.status !== "running"}
            onClick={() => setIsStacksOpen(true)}
          >
            Trackmania servers
            {server.status !== "running" && (
              <span className="text-xs text-muted-foreground">
                The machine must be {ownMachine ? "reachable" : "running"}
              </span>
            )}
          </DropdownMenuItem>
          {capabilities?.metrics && (
            <DropdownMenuItem onClick={() => setIsMetricsOpen(true)}>
              Metrics
            </DropdownMenuItem>
          )}
          {canManage && capabilities?.schedules && (
            <DropdownMenuItem onClick={() => setIsScheduleOpen(true)}>
              Schedule
            </DropdownMenuItem>
          )}
          {canManage && capabilities?.power && server.status === "off" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={isPending}
                onClick={() => power("on")}
              >
                Power on
              </DropdownMenuItem>
            </>
          )}
          {canManage && server.status === "running" && (
            <>
              <DropdownMenuSeparator />
              {capabilities?.power && (
                <DropdownMenuItem
                  disabled={isPending}
                  onClick={() => setConfirm("off")}
                >
                  Power off
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={isPending}
                onClick={() => setConfirm("reboot")}
              >
                Reboot
              </DropdownMenuItem>
            </>
          )}
          {canDelete && capabilities && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={isPending}
                onClick={() =>
                  ownMachine ? setIsUnlinkOpen(true) : setConfirm("delete")
                }
              >
                {ownMachine ? "Unlink" : "Delete"}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {confirm && (
        <ConfirmModal
          isOpen
          onClose={() => setConfirm(null)}
          cancelText="Cancel"
          {...confirmations[confirm]}
        />
      )}

      <Modal
        isOpen={!!setupStep}
        setIsOpen={(open) => {
          if (!open) setSetupStep(undefined);
        }}
        closeOnBackdropClick={false}
      >
        <CustomMachineModal
          data={{ projectId, serverId: server.id, step: setupStep }}
        />
      </Modal>

      <Modal isOpen={isUnlinkOpen} setIsOpen={setIsUnlinkOpen}>
        <UnlinkMachineModal data={{ projectId, server }} />
      </Modal>

      <Modal isOpen={isStacksOpen} setIsOpen={setIsStacksOpen}>
        <CloudStacksModal data={{ projectId, server }} />
      </Modal>

      <Modal isOpen={isScheduleOpen} setIsOpen={setIsScheduleOpen}>
        <CloudPowerScheduleModal
          data={{ projectId, serverId: server.id, serverName: server.name }}
        />
      </Modal>

      <Modal isOpen={isMetricsOpen} setIsOpen={setIsMetricsOpen}>
        <CloudServerMetricsModal
          data={{ projectId, serverId: server.id, serverName: server.name }}
        />
      </Modal>
    </div>
  );
}
