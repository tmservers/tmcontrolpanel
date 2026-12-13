"use client";

import { ModalContent } from "@/components/modals/modal";
import { TmText } from "@/components/tm-text";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DASHBOARD_WIDGET_TYPES,
  type DashboardWidgetType,
} from "@/lib/custom-dashboards";
import { hasPermissionSync } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { widgetRegistry } from "./widgets/registry";
import type { DashboardServerInfo } from "./widgets/types";

export default function AddWidgetModal({
  closeModal,
  servers,
  onAdd,
}: {
  closeModal?: () => void;
  servers: DashboardServerInfo[];
  onAdd: (serverId: string, type: DashboardWidgetType) => void;
}) {
  const [picked, setPicked] = useState<string>();
  const serverId = picked ?? servers[0]?.id;
  const { data: session } = useSession();
  // Only offer widgets the user may use on the chosen server
  const available = DASHBOARD_WIDGET_TYPES.filter((type) => {
    const { permission } = widgetRegistry[type];
    return (
      !permission ||
      (!!serverId && hasPermissionSync(session, permission, serverId))
    );
  });

  return (
    <ModalContent className="sm:max-w-2xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Add widget</DialogTitle>
      </DialogHeader>
      {servers.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You do not have access to any server yet.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="widget-server">Server</Label>
            <Select value={serverId} onValueChange={setPicked}>
              <SelectTrigger id="widget-server" className="w-full">
                <SelectValue placeholder="Select a server" />
              </SelectTrigger>
              <SelectContent>
                {servers.map((server) => (
                  <SelectItem key={server.id} value={server.id}>
                    <TmText text={server.name} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Widget</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {available.map((type) => {
                const { label, description, icon: Icon } = widgetRegistry[type];
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={!serverId}
                    className="flex items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                    onClick={() => {
                      if (!serverId) return;
                      onAdd(serverId, type);
                      closeModal?.();
                    }}
                  >
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">{label}</span>
                      <span className="text-xs text-muted-foreground">
                        {description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </ModalContent>
  );
}
