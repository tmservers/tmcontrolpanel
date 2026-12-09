/* eslint-disable react-hooks/rules-of-hooks */
"use client";
import { deleteCloudProject } from "@/actions/database/cloud-projects";
import ConfirmModal from "@/components/modals/confirm-modal";
import Modal from "@/components/modals/modal";
import DuplicateProjectModal from "@/components/modals/projects/duplicate-project";
import EditProjectModal from "@/components/modals/projects/edit-project";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/hint";
import {
  EC2_REGIONS,
  isAwsProvider,
  isCloudProviderKind,
  PROVIDER_LABELS,
} from "@/lib/cloud/types";
import {
  generatePath,
  getErrorMessage,
  getList,
  hasPermissionSync,
} from "@/lib/utils";
import { routePermissions, routes } from "@/routes";
import type { ClientProject } from "@/services/database/cloud-projects";
import { ServerError } from "@/types/responses";
import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

export const createColumns = (
  refetch: () => void,
): ColumnDef<ClientProject>[] => [
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Project Name" />
    ),
  },
  {
    accessorKey: "provider",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Provider" />
    ),
    cell: ({ row }) => {
      const { provider, region } = row.original;
      const label = isCloudProviderKind(provider)
        ? PROVIDER_LABELS[provider]
        : provider;
      const regionLabel =
        EC2_REGIONS.find((r) => r.id === region)?.label ?? region;
      return <span>{regionLabel ? `${label} (${regionLabel})` : label}</span>;
    },
  },
  {
    accessorKey: "apiTokens",
    header: "API Tokens",
    cell: ({ row }) => {
      if (isAwsProvider(row.original.provider)) return <span>AWS key</span>;
      if (row.original.provider === "custom") {
        return <span className="text-muted-foreground">-</span>;
      }
      const tokens = getList(row.original.apiTokens);
      return <span>{tokens.length}</span>;
    },
  },
  {
    accessorKey: "_count.cloudProjectUsers",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Users" />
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
      const project = row.original;
      const { data: session } = useSession();
      const router = useRouter();
      const [_, startTransition] = useTransition();
      const [isOpen, setIsOpen] = useState(false);
      const [isEditOpen, setIsEditOpen] = useState(false);
      const [isDuplicateOpen, setIsDuplicateOpen] = useState(false);

      const canView = hasPermissionSync(
        session,
        routePermissions.admin.cloud.servers.view,
        project.id,
      );
      const canEdit = hasPermissionSync(
        session,
        routePermissions.admin.cloud.edit,
        project.id,
      );
      const canDuplicate =
        canEdit &&
        hasPermissionSync(session, routePermissions.admin.cloud.create);
      const canDelete = hasPermissionSync(
        session,
        routePermissions.admin.cloud.delete,
        project.id,
      );

      const handleDelete = () => {
        if (!canDelete) {
          toast.error("You do not have permission to delete this project.");
          return;
        }

        startTransition(async () => {
          try {
            const { error } = await deleteCloudProject(project.id);
            if (error) {
              throw new ServerError(error, "DeleteProjectError");
            }
            refetch();
            toast.success("Project successfully deleted");
          } catch (error) {
            toast.error("Error deleting project", {
              description: getErrorMessage(error),
            });
          }
        });
      };

      if (!canView && !canEdit && !canDelete) {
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
              {canView && (
                <DropdownMenuItem
                  disabled={
                    project.provider !== "custom" &&
                    getList(project.apiTokens).length === 0
                  }
                  onClick={() =>
                    router.push(
                      generatePath(routes.admin.cloudProject, {
                        id: project.id,
                      }),
                    )
                  }
                >
                  View project
                </DropdownMenuItem>
              )}

              {canEdit && (
                <>
                  {canView && <DropdownMenuSeparator />}
                  <DropdownMenuItem onClick={() => setIsEditOpen(true)}>
                    Edit project
                  </DropdownMenuItem>
                  {canDuplicate && (
                    <DropdownMenuItem onClick={() => setIsDuplicateOpen(true)}>
                      Duplicate project
                    </DropdownMenuItem>
                  )}
                </>
              )}

              {canDelete && (
                <>
                  {(canView || canEdit) && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setIsOpen(true)}
                  >
                    Delete project
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {canDelete && (
            <ConfirmModal
              isOpen={isOpen}
              onClose={() => setIsOpen(false)}
              onConfirm={handleDelete}
              title="Delete project"
              description={
                project.provider === "custom"
                  ? `Are you sure you want to delete ${project.name}? Your machines and the Trackmania servers on them keep running, but they can no longer be managed from this project.`
                  : `Are you sure you want to delete ${project.name}? Deleting a project does not delete the servers in it. You can manage those servers again when you create a new project with the same API Token.`
              }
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
              <EditProjectModal data={project} onSubmit={refetch} />
            </Modal>
          )}

          {canDuplicate && (
            <Modal
              isOpen={isDuplicateOpen}
              setIsOpen={setIsDuplicateOpen}
              closeOnBackdropClick={false}
            >
              <DuplicateProjectModal data={project} onSubmit={refetch} />
            </Modal>
          )}
        </div>
      );
    },
  },
];
