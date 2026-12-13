"use client";

import {
  createCustomDashboard,
  deleteCustomDashboard,
  duplicateCustomDashboard,
  renameCustomDashboard,
} from "@/actions/database/custom-dashboards";
import ConfirmModal from "@/components/modals/confirm-modal";
import Modal from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useCustomDashboards } from "@/hooks/use-custom-dashboards";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import { ServerError } from "@/types/responses";
import {
  IconCopy,
  IconDots,
  IconLayoutDashboard,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import DashboardNameModal from "./dashboard-name-modal";
import { useDashboardShell } from "./dashboard-shell";

export const dashboardPath = (id: string) =>
  routes.dashboards.detail.replace(":dashboardId", id);

function useInvalidateDashboards() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.customDashboards() });
}

export function CreateDashboardButton() {
  const router = useRouter();
  const invalidate = useInvalidateDashboards();
  const [open, setOpen] = useState(false);

  const create = async (name: string) => {
    const { data, error } = await createCustomDashboard(name);
    if (error) throw new ServerError(error, "CreateCustomDashboardError");
    await invalidate();
    toast.success("Dashboard created");
    router.push(dashboardPath(data.id));
  };

  return (
    <Modal isOpen={open} setIsOpen={setOpen}>
      <DashboardNameModal
        title="New dashboard"
        submitLabel="Create dashboard"
        errorTitle="Failed to create dashboard"
        onSubmit={create}
      />
      <Button>
        <IconPlus />
        New dashboard
      </Button>
    </Modal>
  );
}

function DashboardCard({
  dashboard,
}: {
  dashboard: { id: string; name: string; widgetCount: number; updatedAt: Date };
}) {
  const invalidate = useInvalidateDashboards();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const rename = async (name: string) => {
    const { error } = await renameCustomDashboard(dashboard.id, name);
    if (error) throw new ServerError(error, "RenameCustomDashboardError");
    await invalidate();
    toast.success("Dashboard renamed");
  };

  const duplicate = async () => {
    try {
      const { error } = await duplicateCustomDashboard(dashboard.id);
      if (error) throw new ServerError(error, "DuplicateCustomDashboardError");
      await invalidate();
      toast.success("Dashboard duplicated");
    } catch (error) {
      toast.error("Failed to duplicate dashboard", {
        description: getErrorMessage(error),
      });
    }
  };

  const remove = async () => {
    try {
      const { error } = await deleteCustomDashboard(dashboard.id);
      if (error) throw new ServerError(error, "DeleteCustomDashboardError");
      await invalidate();
      toast.success("Dashboard deleted");
    } catch (error) {
      toast.error("Failed to delete dashboard", {
        description: getErrorMessage(error),
      });
    }
  };

  return (
    <Card className="flex-row items-center gap-3 p-4">
      <IconLayoutDashboard className="size-6 shrink-0 text-muted-foreground" />
      <Link
        href={dashboardPath(dashboard.id)}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="truncate text-sm font-medium">{dashboard.name}</span>
        <span className="text-xs text-muted-foreground">
          {dashboard.widgetCount}{" "}
          {dashboard.widgetCount === 1 ? "widget" : "widgets"} · updated{" "}
          {new Date(dashboard.updatedAt).toLocaleDateString()}
        </span>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${dashboard.name}`}
          >
            <IconDots />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
            <IconPencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={duplicate}>
            <IconCopy />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDeleteOpen(true)}
          >
            <IconTrash />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal isOpen={renameOpen} setIsOpen={setRenameOpen}>
        <DashboardNameModal
          title="Rename dashboard"
          initialName={dashboard.name}
          submitLabel="Rename"
          errorTitle="Failed to rename dashboard"
          onSubmit={rename}
        />
      </Modal>
      <ConfirmModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        title="Delete dashboard"
        description={`Delete "${dashboard.name}"? This cannot be undone.`}
        confirmText="Delete"
        confirmIcon={<IconTrash />}
        cancelText="Cancel"
      />
    </Card>
  );
}

export function DashboardList() {
  // Expand/fullscreen belong to a single dashboard; the list never shows in them
  const { exit } = useDashboardShell();
  useEffect(() => exit(), [exit]);
  const { data, isPending, error, refetch } = useCustomDashboards();

  if (isPending) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
      >
        <span className="sr-only">Loading dashboards</span>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-muted-foreground">
          Could not load your dashboards: {getErrorMessage(error)}
        </p>
        <Button variant="outline" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center">
        <IconLayoutDashboard className="size-8 text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">No dashboards yet</p>
          <p className="text-xs text-muted-foreground">
            Combine widgets from any of your servers on one screen.
          </p>
        </div>
        <CreateDashboardButton />
      </div>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {data.map((dashboard) => (
        <DashboardCard key={dashboard.id} dashboard={dashboard} />
      ))}
    </div>
  );
}
