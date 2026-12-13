"use client";

import { TmText } from "@/components/tm-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { IconGripVertical, IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { WidgetDefinition } from "./widgets/registry";
import type { DashboardServerInfo } from "./widgets/types";

export const WIDGET_DRAG_HANDLE = "dashboard-drag-handle";
export const WIDGET_DRAG_CANCEL = "dashboard-drag-cancel";

export function WidgetFrame({
  definition,
  server,
  editing,
  onRemove,
  children,
}: {
  definition: WidgetDefinition;
  server?: DashboardServerInfo;
  editing: boolean;
  onRemove: () => void;
  children: ReactNode;
}) {
  const Icon = definition.icon;
  return (
    <Card className="h-full gap-0 overflow-hidden">
      <div
        className={cn(
          "flex h-9 shrink-0 items-center gap-2 border-b px-2",
          editing && `${WIDGET_DRAG_HANDLE} cursor-grab active:cursor-grabbing`,
        )}
      >
        {editing && (
          <IconGripVertical className="size-4 shrink-0 text-muted-foreground" />
        )}
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm font-medium">{definition.label}</span>
        <span className="text-muted-foreground">·</span>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {server ? <TmText text={server.name} /> : "Unknown server"}
        </span>
        {editing && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={WIDGET_DRAG_CANCEL}
            aria-label={`Remove ${definition.label} widget`}
            onClick={onRemove}
          >
            <IconX />
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">{children}</div>
    </Card>
  );
}
