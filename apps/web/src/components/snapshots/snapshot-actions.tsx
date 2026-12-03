"use client";

import Modal from "@/components/modals/modal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/hint";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import { MoreHorizontal } from "lucide-react";
import { useState } from "react";
import CloneSnapshotModal from "./clone-snapshot-modal";
import CompareSnapshotsModal from "./compare-snapshots-modal";
import DeleteSnapshotModal from "./delete-snapshot-modal";
import RestoreSnapshotModal from "./restore-snapshot-modal";
import ViewSnapshotModal from "./view-snapshot-modal";

type Dialog = "view" | "compare" | "restore" | "clone" | "delete";

export default function SnapshotActions({
  serverId,
  snapshot,
  refetch,
}: {
  serverId: string;
  snapshot: ServerSnapshotSummary;
  refetch: () => void;
}) {
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const dialogProps = (name: Dialog) => ({
    isOpen: dialog === name,
    setIsOpen: (open: React.SetStateAction<boolean>) => {
      const next = typeof open === "function" ? open(dialog === name) : open;
      setDialog(next ? name : null);
    },
  });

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
          <DropdownMenuItem onClick={() => setDialog("view")}>
            View
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("compare")}>
            Compare with current
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("restore")}>
            Restore
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("clone")}>
            Clone to server
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("delete")}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Modal {...dialogProps("view")}>
        <ViewSnapshotModal serverId={serverId} data={snapshot} />
      </Modal>
      <Modal {...dialogProps("compare")}>
        <CompareSnapshotsModal
          serverId={serverId}
          data={{ from: snapshot.id, to: "current" }}
        />
      </Modal>
      <Modal {...dialogProps("restore")} closeOnBackdropClick={false}>
        <RestoreSnapshotModal
          serverId={serverId}
          data={snapshot}
          onSubmit={refetch}
        />
      </Modal>
      <Modal {...dialogProps("clone")} closeOnBackdropClick={false}>
        <CloneSnapshotModal
          serverId={serverId}
          data={snapshot}
          onSubmit={refetch}
        />
      </Modal>
      <Modal {...dialogProps("delete")} closeOnBackdropClick={false}>
        <DeleteSnapshotModal
          serverId={serverId}
          data={snapshot}
          onSubmit={refetch}
        />
      </Modal>
    </div>
  );
}
