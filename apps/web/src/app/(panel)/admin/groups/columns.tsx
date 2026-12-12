/* eslint-disable react-hooks/rules-of-hooks */
"use client";
import { deleteGroup } from "@/actions/database/groups";
import BooleanDisplay from "@/components/boolean-display";
import GroupApiKeysModal from "@/components/modals/api-keys/group-api-keys";
import ConfirmModal from "@/components/modals/confirm-modal";
import GroupDiscordModal from "@/components/modals/discord/group-discord";
import EditGroupModal from "@/components/modals/groups/edit-group";
import EditGroupThemeModal from "@/components/modals/groups/edit-group-theme";
import GroupBansModal from "@/components/modals/groups/group-bans";
import Modal from "@/components/modals/modal";
import GroupWebhooksModal from "@/components/modals/webhooks/group-webhooks";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Hint, IconButton } from "@/components/ui/hint";
import { useDiscordEnabled } from "@/hooks/use-discord";
import { getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import type { GroupsWithUsersWithServers } from "@/services/database/groups";
import { ServerError } from "@/types/responses";
import { IconCheck, IconX } from "@tabler/icons-react";
import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal } from "lucide-react";
import { useSession } from "next-auth/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

export const createColumns = (
  refetch: () => void,
): ColumnDef<GroupsWithUsersWithServers>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Group Name"} />
    ),
  },
  {
    accessorKey: "description",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Description"} />
    ),
  },
  {
    accessorKey: "_count.groupMembers",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Members"} />
    ),
  },
  {
    accessorKey: "public",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Public"} />
    ),
    cell: ({ row }) => (
      <Hint
        label={
          row.getValue("public")
            ? "Public group, anyone can see it"
            : "Private group"
        }
        wrap
      >
        <BooleanDisplay
          value={row.getValue("public") as boolean}
          falseIcon={IconX}
          trueIcon={IconCheck}
        />
      </Hint>
    ),
  },
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={"Created At"} />
    ),
    cell: ({ row }) => {
      const date = row.original.createdAt;
      return (
        <span>
          {date.toLocaleDateString()} {date.toLocaleTimeString()}
        </span>
      );
    },
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const group = row.original;
      const { data: session, update } = useSession();
      const [_, startTransition] = useTransition();
      const [isOpen, setIsOpen] = useState(false);
      const [isEditOpen, setIsEditOpen] = useState(false);
      const [isThemeOpen, setIsThemeOpen] = useState(false);
      const [isKeysOpen, setIsKeysOpen] = useState(false);
      const [isWebhooksOpen, setIsWebhooksOpen] = useState(false);
      const [isDiscordOpen, setIsDiscordOpen] = useState(false);
      const discordEnabled = useDiscordEnabled();
      const [isBansOpen, setIsBansOpen] = useState(false);

      const canEdit = hasPermissionSync(
        session,
        routePermissions.admin.groups.edit,
        group.id,
      );
      const canDelete = hasPermissionSync(
        session,
        routePermissions.admin.groups.delete,
        group.id,
      );
      const canManageKeys = hasPermissionSync(
        session,
        routePermissions.admin.groups.apiKeys,
        group.id,
      );

      const canManageWebhooks = hasPermissionSync(
        session,
        routePermissions.admin.groups.webhooks,
        group.id,
      );

      const canManageDiscord =
        discordEnabled &&
        hasPermissionSync(
          session,
          routePermissions.admin.groups.discord,
          group.id,
        );

      const canManageBans = hasPermissionSync(
        session,
        routePermissions.admin.groups.bans,
        group.id,
      );

      const handleDelete = () => {
        if (!canDelete) {
          toast.error("You do not have permission to delete this group.");
          return;
        }

        startTransition(async () => {
          try {
            const { error } = await deleteGroup(group.id);
            if (error) {
              throw new ServerError(error, "DeleteGroupError");
            }
            refetch();
            update();
            toast.success("Group successfully deleted");
          } catch (error) {
            toast.error("Error deleting group", {
              description: getErrorMessage(error),
            });
          }
        });
      };

      if (
        !canEdit &&
        !canDelete &&
        !canManageKeys &&
        !canManageWebhooks &&
        !canManageDiscord &&
        !canManageBans
      ) {
        return null;
      }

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
            <DropdownMenuContent align="end">
              {canEdit && (
                <DropdownMenuItem onClick={() => setIsEditOpen(true)}>
                  Edit group
                </DropdownMenuItem>
              )}
              {canEdit && (
                <DropdownMenuItem onClick={() => setIsThemeOpen(true)}>
                  Edit theme
                </DropdownMenuItem>
              )}
              {canManageKeys && (
                <DropdownMenuItem onClick={() => setIsKeysOpen(true)}>
                  API keys
                </DropdownMenuItem>
              )}
              {canManageWebhooks && (
                <DropdownMenuItem onClick={() => setIsWebhooksOpen(true)}>
                  Webhooks
                </DropdownMenuItem>
              )}
              {canManageDiscord && (
                <DropdownMenuItem onClick={() => setIsDiscordOpen(true)}>
                  Discord
                </DropdownMenuItem>
              )}
              {canManageBans && (
                <DropdownMenuItem onClick={() => setIsBansOpen(true)}>
                  Bans
                </DropdownMenuItem>
              )}
              {(canEdit ||
                canManageKeys ||
                canManageWebhooks ||
                canManageDiscord ||
                canManageBans) &&
                canDelete && <DropdownMenuSeparator />}
              {canDelete && (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setIsOpen(true)}
                >
                  Delete group
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {canDelete && (
            <ConfirmModal
              isOpen={isOpen}
              onClose={() => setIsOpen(false)}
              onConfirm={handleDelete}
              title="Delete group"
              description={`Are you sure you want to delete ${group.name}?`}
              confirmText="Delete"
              cancelText="Cancel"
            />
          )}

          {canEdit && (
            <Modal
              isOpen={isEditOpen}
              setIsOpen={setIsEditOpen}
              closeOnBackdropClick={false}
            >
              <EditGroupModal onSubmit={refetch} data={group} />
            </Modal>
          )}

          {canManageKeys && (
            <Modal isOpen={isKeysOpen} setIsOpen={setIsKeysOpen}>
              <GroupApiKeysModal data={group} />
            </Modal>
          )}

          {canManageWebhooks && (
            <Modal isOpen={isWebhooksOpen} setIsOpen={setIsWebhooksOpen}>
              <GroupWebhooksModal data={group} />
            </Modal>
          )}

          {canManageDiscord && (
            <Modal isOpen={isDiscordOpen} setIsOpen={setIsDiscordOpen}>
              <GroupDiscordModal data={group} />
            </Modal>
          )}

          {canManageBans && (
            <Modal isOpen={isBansOpen} setIsOpen={setIsBansOpen}>
              <GroupBansModal data={group} />
            </Modal>
          )}

          {canEdit && (
            <Modal
              isOpen={isThemeOpen}
              setIsOpen={setIsThemeOpen}
              closeOnBackdropClick={false}
            >
              <EditGroupThemeModal onSubmit={refetch} data={group} />
            </Modal>
          )}
        </div>
      );
    },
  },
];
