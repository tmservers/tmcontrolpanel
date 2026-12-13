"use client";

import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCustomDashboard } from "@/hooks/use-custom-dashboards";
import { getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import { IconLayoutDashboard } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect } from "react";
import { DashboardEditor } from "./dashboard-editor";
import { useDashboardShell } from "./dashboard-shell";
import { DashboardSwitcher } from "./dashboard-switcher";

export function DashboardNotFound() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center">
      <IconLayoutDashboard className="size-8 text-muted-foreground" />
      <div>
        <p className="text-sm font-medium">Dashboard not found</p>
        <p className="text-xs text-muted-foreground">
          It may have been deleted, or it belongs to another account.
        </p>
      </div>
      <Button asChild variant="outline">
        <Link href={routes.dashboards.index}>Back to dashboards</Link>
      </Button>
    </div>
  );
}

export function DashboardView({ dashboardId }: { dashboardId: string }) {
  const { data, isPending, error, refetch } = useCustomDashboard(dashboardId);
  // The error states have no exit buttons, so leave expand/fullscreen for them
  const { exit } = useDashboardShell();
  useEffect(() => {
    if (error) exit();
  }, [error, exit]);

  if (isPending) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Loading dashboard</span>
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error) {
    const message = getErrorMessage(error);
    if (/not found/i.test(message)) return <DashboardNotFound />;
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-muted-foreground">
          Could not load the dashboard: {message}
        </p>
        <Button variant="outline" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <DashboardSwitcher currentId={data.id} currentName={data.name} />
        }
        description="Widgets from any of your servers, arranged the way you want."
      />
      <DashboardEditor
        key={data.id}
        dashboardId={data.id}
        dashboardName={data.name}
        access={data.access}
        ownerName={data.ownerName}
        initialLayout={data.layout}
      />
    </div>
  );
}
