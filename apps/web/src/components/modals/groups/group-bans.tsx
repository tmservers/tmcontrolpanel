"use client";

import { ModalContent } from "@/components/modals/modal";
import { PaginationTable } from "@/components/table/pagination-table";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import GroupBanForm from "@/forms/admin/group/group-ban-form";
import { useQueryClient } from "@tanstack/react-query";
import { DefaultModalProps } from "../default-props";
import GroupBansActions from "./group-bans-actions";
import { createColumns } from "./group-bans-columns";

export default function GroupBansModal({
  data: group,
}: DefaultModalProps<{ id: string; name: string }>) {
  const queryClient = useQueryClient();

  if (!group) return null;

  const endpoint = `/api/groups/${encodeURIComponent(group.id)}/bans`;

  return (
    <ModalContent
      className="sm:max-w-5xl"
      aria-describedby="group-bans-description"
    >
      <DialogHeader className="pr-6">
        <DialogTitle>Bans of {group.name}</DialogTitle>
        <DialogDescription id="group-bans-description">
          Players banned here are kicked from every server in this group when
          they join.
        </DialogDescription>
      </DialogHeader>
      <GroupBanForm
        groupId={group.id}
        callback={() =>
          queryClient.invalidateQueries({ queryKey: ["paginated", endpoint] })
        }
      />
      <div className="min-w-0">
        <PaginationTable
          createColumns={createColumns}
          endpoint={endpoint}
          args={group.id}
          actions={(refetch) => (
            <GroupBansActions group={group} refetch={refetch} />
          )}
          filter
        />
      </div>
    </ModalContent>
  );
}
