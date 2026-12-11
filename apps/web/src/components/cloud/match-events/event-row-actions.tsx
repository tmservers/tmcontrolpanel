"use client";

import { endMatchEvent, reloadMatchSetup } from "@/actions/cloud/match-events";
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
import { getMatchEventResults } from "@/lib/api-client/cloud";
import { queryKeys } from "@/lib/api-client/query";
import { generatePath, getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import type {
  MatchEventRow,
  MatchSetupRow,
} from "@/services/cloud/match-events";
import { useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import ChangeEndModal from "./change-end-modal";
import { RUNNING_STATUSES } from "./helpers";
import PlanEventModal from "./plan-event-modal";

type Confirm = "cancel" | "end" | "reload";

export default function EventRowActions({
  projectId,
  event,
  setups,
  loginCount,
  canManage,
}: {
  projectId: string;
  event: MatchEventRow;
  setups: MatchSetupRow[];
  loginCount: number;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [isChangeOpen, setIsChangeOpen] = useState(false);
  const [isDuplicateOpen, setIsDuplicateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  // Once the machine is being created, only the end can still move
  const canEdit = canManage && event.status === "scheduled";
  const canChangeEnd =
    canManage && RUNNING_STATUSES.includes(event.status) && !event.endRequested;
  const canReload =
    canManage &&
    event.status === "ready" &&
    !event.endRequested &&
    !!event.setup;
  const canCancel = canManage && event.status === "scheduled";
  const canEnd =
    canManage && RUNNING_STATUSES.includes(event.status) && !event.endRequested;

  async function download() {
    try {
      const { data, error } = await getMatchEventResults(projectId, event.id);
      if (error) throw new Error(error);
      const blob = new Blob([data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${event.name.replace(/[^A-Za-z0-9_-]+/g, "-")}-results.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast.error("Failed to download results", {
        description: getErrorMessage(error),
      });
    }
  }

  async function end(cancel: boolean) {
    try {
      const { error } = await endMatchEvent(projectId, event.id);
      if (error) throw new Error(error);
      toast.success(
        cancel
          ? "Event cancelled"
          : "The server is being deleted. This takes up to a minute.",
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(projectId),
      });
    } catch (error) {
      toast.error(cancel ? "Failed to cancel event" : "Failed to end event", {
        description: getErrorMessage(error),
      });
    }
  }

  async function reload() {
    try {
      const { error } = await reloadMatchSetup(projectId, event.id);
      if (error) throw new Error(error);
      toast.success("The setup is loaded again within a few minutes");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.matchEvents(projectId),
      });
    } catch (error) {
      toast.error("Failed to load the setup again", {
        description: getErrorMessage(error),
      });
    }
  }

  const confirmations = {
    reload: {
      title: "Load setup again",
      description: `Replace the maps and settings of ${event.name} with those of its setup? A match that is being played is interrupted.`,
      confirmText: "Load setup",
      onConfirm: reload,
    },
    cancel: {
      title: "Cancel event",
      description: `Cancel ${event.name}? No server is created for it.`,
      confirmText: "Cancel event",
      onConfirm: () => end(true),
    },
    end: {
      title: "End now and delete server",
      description: `Delete the machine of ${event.name} now? The machine and everything on it are deleted, including players still on the server. Recorded results stay available.`,
      confirmText: "End and delete",
      onConfirm: () => end(false),
    },
  };

  const hasItems =
    event.panelServerId || event.hasResults || canManage || canChangeEnd;
  if (!hasItems) return null;

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Actions"
            delay={600}
            variant="ghost"
            className="h-8 w-8 p-0"
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {event.panelServerId && (
            <DropdownMenuItem asChild>
              <Link
                href={generatePath(routes.servers.game, {
                  id: event.panelServerId,
                })}
              >
                Open server
              </Link>
            </DropdownMenuItem>
          )}
          {event.hasResults && (
            <DropdownMenuItem onClick={download}>
              Download results
            </DropdownMenuItem>
          )}
          {canReload && (
            <DropdownMenuItem onClick={() => setConfirm("reload")}>
              Load setup again
            </DropdownMenuItem>
          )}
          {canEdit && (
            <DropdownMenuItem onClick={() => setIsEditOpen(true)}>
              Edit event
            </DropdownMenuItem>
          )}
          {canChangeEnd && (
            <DropdownMenuItem onClick={() => setIsChangeOpen(true)}>
              Change end time
            </DropdownMenuItem>
          )}
          {canManage && (
            <DropdownMenuItem onClick={() => setIsDuplicateOpen(true)}>
              Duplicate
            </DropdownMenuItem>
          )}
          {(canCancel || canEnd) && <DropdownMenuSeparator />}
          {canCancel && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setConfirm("cancel")}
            >
              Cancel event
            </DropdownMenuItem>
          )}
          {canEnd && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setConfirm("end")}
            >
              End now and delete server
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {confirm && (
        <ConfirmModal
          isOpen
          onClose={() => setConfirm(null)}
          cancelText="Keep"
          {...confirmations[confirm]}
        />
      )}

      <Modal isOpen={isChangeOpen} setIsOpen={setIsChangeOpen}>
        <ChangeEndModal data={{ projectId, event }} />
      </Modal>

      <Modal
        isOpen={isEditOpen}
        setIsOpen={setIsEditOpen}
        closeOnBackdropClick={false}
      >
        <PlanEventModal
          data={{ projectId, setups, loginCount, editOf: event }}
        />
      </Modal>

      <Modal
        isOpen={isDuplicateOpen}
        setIsOpen={setIsDuplicateOpen}
        closeOnBackdropClick={false}
      >
        <PlanEventModal
          data={{ projectId, setups, loginCount, duplicateOf: event }}
        />
      </Modal>
    </div>
  );
}
