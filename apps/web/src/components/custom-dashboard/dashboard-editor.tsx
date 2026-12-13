"use client";

import { saveCustomDashboardLayout } from "@/actions/database/custom-dashboards";
import { usePageHotkeys } from "@/components/hotkeys/hotkeys-provider";
import Modal from "@/components/modals/modal";
import { TmText } from "@/components/tm-text";
import { Button } from "@/components/ui/button";
import { useDashboardServers } from "@/hooks/use-custom-dashboards";
import { useIsMobile } from "@/hooks/use-mobile";
import { queryKeys } from "@/lib/api-client/query";
import {
  DASHBOARD_ROW_HEIGHT,
  type DashboardLayout,
  type DashboardWidget,
  type DashboardWidgetType,
} from "@/lib/custom-dashboards";
import { cn, getErrorMessage } from "@/lib/utils";
import { LiveServersProvider } from "@/providers/live-servers-provider";
import { useServers } from "@/providers/servers-provider";
import type { DashboardAccess } from "@/services/database/custom-dashboards";
import { ServerError } from "@/types/responses";
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconDeviceFloppy,
  IconLayoutGrid,
  IconMaximize,
  IconMinimize,
  IconPencil,
  IconPlus,
  IconShare,
  IconX,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import AddWidgetModal from "./add-widget-modal";
import { DashboardGrid } from "./dashboard-grid";
import { useDashboardShell } from "./dashboard-shell";
import ShareDashboardModal from "./share-dashboard-modal";
import { WidgetContent } from "./widget-content";
import { WidgetFrame } from "./widget-frame";
import { widgetRegistry } from "./widgets/registry";
import type { DashboardServerInfo } from "./widgets/types";

const serialize = (widgets: DashboardWidget[]) =>
  JSON.stringify([...widgets].sort((a, b) => a.id.localeCompare(b.id)));

export function DashboardEditor({
  dashboardId,
  dashboardName,
  access,
  ownerName,
  initialLayout,
}: {
  dashboardId: string;
  dashboardName: string;
  access: DashboardAccess;
  ownerName: string;
  initialLayout: DashboardLayout;
}) {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const viewable = useDashboardServers();
  // Status feed only covers group servers; others (e.g. an admin's) have unknown status
  const { servers: statuses } = useServers();
  const serversLoading = viewable.isPending;

  const [saved, setSaved] = useState(initialLayout.widgets);
  const [draft, setDraft] = useState(initialLayout.widgets);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const fullscreen = useDashboardShell();

  const dirty = editing && serialize(draft) !== serialize(saved);

  const { dirtyRef } = fullscreen;
  useEffect(() => {
    dirtyRef.current = dirty;
    return () => {
      dirtyRef.current = false;
    };
  }, [dirty, dirtyRef]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const servers = useMemo<DashboardServerInfo[]>(() => {
    const statusById = new Map(statuses.map((s) => [s.id, s.isConnected]));
    return (viewable.data ?? []).map((s) => ({
      ...s,
      isConnected: statusById.get(s.id),
    }));
  }, [viewable.data, statuses]);

  const serverById = useMemo(
    () => new Map(servers.map((s) => [s.id, s])),
    [servers],
  );

  // Sockets only for servers the user can view and that aren't known to be offline
  const liveServerIds = useMemo(
    () => [
      ...new Set(
        draft
          .filter((w) => {
            const server = serverById.get(w.serverId);
            return server && server.isConnected !== false;
          })
          .map((w) => w.serverId),
      ),
    ],
    [draft, serverById],
  );

  const mayEdit = access !== "view";
  const canEdit = mayEdit && !isMobile;
  const isEditing = editing && canEdit;

  const addWidget = (serverId: string, type: DashboardWidgetType) => {
    const { defaultSize } = widgetRegistry[type];
    const y = draft.reduce((bottom, w) => Math.max(bottom, w.y + w.h), 0);
    setDraft([
      ...draft,
      {
        id: crypto.randomUUID(),
        type,
        serverId,
        x: 0,
        y,
        w: defaultSize.w,
        h: defaultSize.h,
      },
    ]);
  };

  const cancel = () => {
    setDraft(saved);
    setEditing(false);
  };

  const save = async () => {
    setSaving(true);
    try {
      const layout: DashboardLayout = { version: 1, widgets: draft };
      const { data, error } = await saveCustomDashboardLayout(
        dashboardId,
        layout,
      );
      if (error) throw new ServerError(error, "SaveCustomDashboardError");
      setSaved(draft);
      setEditing(false);
      queryClient.setQueryData(queryKeys.customDashboard(dashboardId), data);
      queryClient.invalidateQueries({
        queryKey: queryKeys.customDashboards(),
        exact: true,
      });
      toast.success("Dashboard saved");
    } catch (error) {
      toast.error("Failed to save dashboard", {
        description: getErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const renderWidget = useCallback(
    (widget: DashboardWidget) => (
      <WidgetFrame
        definition={widgetRegistry[widget.type]}
        server={serverById.get(widget.serverId)}
        editing={isEditing}
        onRemove={() => setDraft((d) => d.filter((w) => w.id !== widget.id))}
      >
        <WidgetContent
          widget={widget}
          server={serverById.get(widget.serverId)}
          serversLoading={serversLoading}
        />
      </WidgetFrame>
    ),
    [serverById, isEditing, serversLoading],
  );

  usePageHotkeys({
    "dashboard.expand": () =>
      fullscreen.mode === "window"
        ? fullscreen.exit()
        : fullscreen.enter("window"),
    "dashboard.fullscreen": () =>
      fullscreen.mode === "screen"
        ? fullscreen.exit()
        : fullscreen.enter("screen"),
    "dashboard.edit": canEdit && !editing ? () => setEditing(true) : undefined,
    "dashboard.addWidget":
      isEditing && !saving ? () => setAddOpen(true) : undefined,
    "dashboard.save": isEditing && dirty && !saving ? save : undefined,
  });

  const stacked = [...draft].sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <LiveServersProvider serverIds={liveServerIds}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {isEditing ? (
            <>
              <Modal isOpen={addOpen} setIsOpen={setAddOpen}>
                <AddWidgetModal servers={servers} onAdd={addWidget} />
                <Button variant="outline" disabled={saving}>
                  <IconPlus />
                  Add widget
                </Button>
              </Modal>
              <div className="ml-auto flex gap-2">
                <Button variant="outline" onClick={cancel} disabled={saving}>
                  <IconX />
                  Cancel
                </Button>
                <Button onClick={save} disabled={saving || !dirty}>
                  <IconDeviceFloppy />
                  {saving ? "Saving..." : "Save"}
                </Button>
              </div>
            </>
          ) : (
            <>
              {mayEdit && (
                <Button
                  variant="outline"
                  disabled={!canEdit}
                  onClick={() => setEditing(true)}
                >
                  <IconPencil />
                  Edit layout
                </Button>
              )}
              {access === "owner" && (
                <Modal>
                  <ShareDashboardModal
                    dashboardId={dashboardId}
                    dashboardName={dashboardName}
                  />
                  <Button variant="outline">
                    <IconShare />
                    Share
                  </Button>
                </Modal>
              )}
            </>
          )}
          {access !== "owner" && (
            <p className="text-xs text-muted-foreground">
              {access === "view" ? "View only · shared by " : "Shared by "}
              <TmText text={ownerName} />
            </p>
          )}
          {isMobile && mayEdit && (
            <p className="text-xs text-muted-foreground">
              Editing needs a larger screen. Widgets are stacked here.
            </p>
          )}
          <div className={cn("flex gap-2", !isEditing && "ml-auto")}>
            {/* Each mode's exit button takes the place of the button that entered it */}
            {fullscreen.mode === "window" ? (
              <Button
                variant="outline"
                collapse="sm"
                aria-label="Collapse"
                onClick={fullscreen.exit}
              >
                <IconArrowsMinimize />
                Collapse
              </Button>
            ) : (
              !fullscreen.active && (
                <Button
                  variant="outline"
                  collapse="sm"
                  aria-label="Expand to fill the window"
                  onClick={() => fullscreen.enter("window")}
                >
                  <IconArrowsMaximize />
                  Expand
                </Button>
              )
            )}
            {fullscreen.mode === "screen" ? (
              <Button
                variant="outline"
                collapse="sm"
                aria-label="Exit fullscreen"
                onClick={fullscreen.exit}
              >
                <IconMinimize />
                Exit fullscreen
              </Button>
            ) : (
              <Button
                variant="outline"
                collapse="sm"
                aria-label="Fullscreen"
                onClick={() => fullscreen.enter("screen")}
              >
                <IconMaximize />
                Fullscreen
              </Button>
            )}
          </div>
        </div>

        {draft.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center text-muted-foreground">
            <IconLayoutGrid className="size-8" />
            <p className="text-sm font-medium text-foreground">
              This dashboard is empty
            </p>
            <p className="text-xs">
              {!mayEdit
                ? "Nothing has been added yet."
                : !canEdit
                  ? "Open it on a larger screen to add widgets."
                  : isEditing
                    ? "Use Add widget to pick widgets from any of your servers."
                    : "Choose Edit layout, then add widgets from any of your servers."}
            </p>
          </div>
        ) : isMobile ? (
          <div className="flex flex-col gap-3">
            {stacked.map((widget) => (
              <div
                key={widget.id}
                style={{ height: widget.h * (DASHBOARD_ROW_HEIGHT + 12) }}
              >
                {renderWidget(widget)}
              </div>
            ))}
          </div>
        ) : (
          <DashboardGrid
            widgets={draft}
            editing={isEditing}
            onChange={setDraft}
            renderWidget={renderWidget}
          />
        )}
      </div>
    </LiveServersProvider>
  );
}
