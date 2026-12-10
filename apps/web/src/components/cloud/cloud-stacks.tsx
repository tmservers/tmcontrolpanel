"use client";

import { cloudStackAction, deleteCloudStack } from "@/actions/cloud/setup";
import ConfirmModal from "@/components/modals/confirm-modal";
import { DefaultModalProps } from "@/components/modals/default-props";
import Modal, { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CONTROLLERS } from "@/forms/admin/cloud/quick-setup/controller-fields";
import CloudStackForm from "@/forms/admin/cloud/setup-steps/cloud/cloud-stack-form";
import { useCloudStacks } from "@/hooks/use-cloud-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { queryKeys } from "@/lib/api-client/query";
import { MAX_STACK_NUMBER, type CloudStack } from "@/lib/cloud/stacks";
import type { CloudServer } from "@/lib/cloud/types";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import type { ServerResponse } from "@/types/responses";
import {
  IconLoader2,
  IconLogs,
  IconPlayerStop,
  IconPlus,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import CloudStackLogsModal from "./cloud-stack-logs";

type StackOperation = "restart" | "stop" | "delete";

const MESSAGES: Record<StackOperation, [string, string]> = {
  restart: ["restarted", "Failed to restart"],
  stop: ["stopped", "Failed to stop"],
  delete: ["deleted", "Failed to delete"],
};

export default function CloudStacksModal({
  data,
}: DefaultModalProps<{ projectId: string; server: CloudServer }>) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const [running, setRunning] = useState<{
    number: number;
    operation: StackOperation;
  }>();
  const [toDelete, setToDelete] = useState<CloudStack | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);

  const projectId = data?.projectId ?? "";
  const serverId = data?.server.id ?? "";
  const stacks = useCloudStacks(projectId, serverId, !!data);
  useQueryErrorToast(stacks.error, "Failed to fetch Trackmania servers");

  if (!data) return null;

  const can = (permissions: string[]) =>
    hasPermissionSync(session, permissions, projectId);
  const canCreate = can(routePermissions.admin.cloud.servers.create);
  const canManage = can(routePermissions.admin.cloud.servers.manage);
  const canDelete = can(routePermissions.admin.cloud.servers.delete);

  // New stacks are numbered after the highest one, so gaps don't free up room
  const full = !!stacks.data?.some((s) => s.number >= MAX_STACK_NUMBER);

  const run = (stack: CloudStack, operation: StackOperation) => {
    const [done, failed] = MESSAGES[operation];
    setRunning({ number: stack.number, operation });
    startTransition(async () => {
      try {
        const action: Promise<ServerResponse> =
          operation === "delete"
            ? deleteCloudStack(projectId, serverId, stack.number)
            : cloudStackAction(projectId, serverId, stack.number, operation);
        const { error } = await action;
        if (error) throw new Error(error);
        toast.success(`${stack.name} ${done}`);
      } catch (error) {
        toast.error(`${failed} ${stack.name}`, {
          description: getErrorMessage(error),
        });
      } finally {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.cloud.servers(projectId),
        });
      }
    });
  };

  const icon = (
    stack: CloudStack,
    operation: StackOperation,
    idle: React.ReactNode,
  ) =>
    isPending &&
    running?.number === stack.number &&
    running.operation === operation ? (
      <IconLoader2 className="animate-spin" />
    ) : (
      idle
    );

  const addButton = (
    <Button
      type="button"
      size="sm"
      disabled={!stacks.data || full || isPending}
      onClick={() => setIsAddOpen(true)}
    >
      <IconPlus />
      Add Trackmania server
    </Button>
  );

  return (
    <ModalContent className="sm:max-w-[min(48rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          Trackmania servers on {data.server.name}
        </DialogTitle>
      </DialogHeader>

      {stacks.error && !stacks.data ? (
        <p role="alert" className="text-sm text-destructive">
          Failed to load Trackmania servers: {getErrorMessage(stacks.error)}
        </p>
      ) : !stacks.data ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading Trackmania servers...
        </p>
      ) : stacks.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Trackmania servers on this machine.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {stacks.data.map((stack) => (
            <li
              key={stack.number}
              className="flex flex-col gap-2 rounded-md border p-3"
            >
              <h3 className="text-sm font-semibold break-words">
                {stack.name}
              </h3>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {[
                  ["Game port", stack.port],
                  ["XML-RPC port", stack.xmlrpcPort],
                  ["File manager port", stack.fmPort],
                  [
                    "Controller",
                    CONTROLLERS.find((c) => c.value === stack.controller)
                      ?.label ?? "None",
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>

              {(canManage || canDelete) && (
                <div className="flex flex-wrap gap-2">
                  {canManage && (
                    <>
                      {/* Older stacks have no restart and stop scripts */}
                      {stack.version >= 1 && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            onClick={() => run(stack, "restart")}
                          >
                            {icon(stack, "restart", <IconRefresh />)}
                            Restart
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            onClick={() => run(stack, "stop")}
                          >
                            {icon(stack, "stop", <IconPlayerStop />)}
                            Stop
                          </Button>
                        </>
                      )}
                      <Modal>
                        <CloudStackLogsModal
                          data={{ projectId, serverId, stack }}
                        />
                        <Button type="button" variant="outline" size="sm">
                          <IconLogs />
                          Logs
                        </Button>
                      </Modal>
                    </>
                  )}
                  {canDelete && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setToDelete(stack)}
                    >
                      {icon(stack, "delete", <IconTrash />)}
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canCreate && (
        <div className="flex flex-col items-start gap-1">
          {addButton}
          {full && (
            <p className="text-xs text-muted-foreground">
              A machine has {MAX_STACK_NUMBER + 1} server slots and the last one
              is in use.
            </p>
          )}
        </div>
      )}

      <Modal
        isOpen={isAddOpen}
        setIsOpen={setIsAddOpen}
        closeOnBackdropClick={false}
      >
        <AddStackModal data={{ projectId, server: data.server }} />
      </Modal>

      {toDelete && (
        <ConfirmModal
          isOpen
          onClose={() => setToDelete(null)}
          onConfirm={() => run(toDelete, "delete")}
          title="Delete Trackmania server"
          description={`Are you sure you want to delete ${toDelete.name}? Its containers and data are removed permanently. A linked panel server stays and has to be deleted separately.`}
          confirmText="Delete"
          cancelText="Cancel"
        />
      )}
    </ModalContent>
  );
}

function AddStackModal({
  closeModal,
  data,
}: DefaultModalProps<{ projectId: string; server: CloudServer }>) {
  if (!data) return null;

  return (
    <ModalContent className="sm:max-w-[min(36rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          Add Trackmania server to {data.server.name}
        </DialogTitle>
      </DialogHeader>
      <CloudStackForm
        projectId={data.projectId}
        serverId={data.server.id}
        onAdded={closeModal}
      />
    </ModalContent>
  );
}
