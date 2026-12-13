"use client";

import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardWidget } from "@/lib/custom-dashboards";
import { hasPermissionSync } from "@/lib/utils";
import { routePermissions } from "@/routes";
import {
  IconLock,
  IconPlugConnectedX,
  IconServerOff,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { memo } from "react";
import { widgetRegistry } from "./widgets/registry";
import type { DashboardServerInfo } from "./widgets/types";

function Placeholder({
  icon: Icon,
  title,
  hint,
}: {
  icon: typeof IconServerOff;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-muted-foreground">
      <Icon className="size-6" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="text-xs">{hint}</p>
    </div>
  );
}

// Memoised on what it renders, so moving or resizing a widget skips its content
export const WidgetContent = memo(
  WidgetContentInner,
  (a, b) =>
    a.widget.type === b.widget.type &&
    a.widget.serverId === b.widget.serverId &&
    a.server === b.server &&
    a.serversLoading === b.serversLoading,
);

function WidgetContentInner({
  widget,
  server,
  serversLoading,
}: {
  widget: DashboardWidget;
  server?: DashboardServerInfo;
  serversLoading: boolean;
}) {
  const { data: session } = useSession();

  if (!server) {
    if (serversLoading) return <Skeleton className="h-full min-h-16 w-full" />;
    return (
      <Placeholder
        icon={IconServerOff}
        title="No access or server removed"
        hint="You can no longer use this server. Remove the widget in edit mode."
      />
    );
  }
  if (server.isConnected === false) {
    return (
      <Placeholder
        icon={IconPlugConnectedX}
        title="Server offline"
        hint="This widget returns once the server is back online."
      />
    );
  }

  const { Component, permission } = widgetRegistry[widget.type];
  if (permission && !hasPermissionSync(session, permission, widget.serverId)) {
    return (
      <Placeholder
        icon={IconLock}
        title="You don't have access to this widget"
        hint="Ask a server admin for the role this widget needs."
      />
    );
  }
  const canActions = hasPermissionSync(
    session,
    routePermissions.servers.live.actions,
    widget.serverId,
  );
  return <Component serverId={widget.serverId} canActions={canActions} />;
}
