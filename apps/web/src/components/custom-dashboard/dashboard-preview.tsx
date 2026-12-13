"use client";

import {
  DASHBOARD_GRID_COLUMNS,
  type DashboardWidget,
} from "@/lib/custom-dashboards";
import { stripTmTags } from "@/lib/tmtags";
import { cn } from "@/lib/utils";
import { IconLayoutGrid } from "@tabler/icons-react";
import { widgetMeta } from "./widgets/meta";

// One tint per server; distinct hues because the theme's chart colours are all one green.
// Full class names so Tailwind generates them.
const SERVER_TINTS = [
  "border-sky-500/60 bg-sky-500/20 text-sky-600 dark:text-sky-400",
  "border-amber-500/60 bg-amber-500/20 text-amber-600 dark:text-amber-400",
  "border-emerald-500/60 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400",
  "border-rose-500/60 bg-rose-500/20 text-rose-600 dark:text-rose-400",
  "border-violet-500/60 bg-violet-500/20 text-violet-600 dark:text-violet-400",
  "border-orange-500/60 bg-orange-500/20 text-orange-600 dark:text-orange-400",
];

// Short layouts keep their proportions instead of stretching to fill the preview
const MIN_ROWS = 16;

// Wireframe of a dashboard's grid: each widget as a box at its position, tinted per server
export function DashboardPreview({
  widgets,
  serverNames,
  className,
}: {
  widgets: DashboardWidget[];
  serverNames: Map<string, string>;
  className?: string;
}) {
  if (widgets.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center justify-center gap-2 rounded-md border border-dashed text-xs text-muted-foreground",
          className,
        )}
      >
        <IconLayoutGrid className="size-4" />
        Empty dashboard
      </div>
    );
  }

  const rows = Math.max(MIN_ROWS, ...widgets.map((w) => w.y + w.h));
  // Same server, same tint, in order of first appearance
  const serverOrder = [...new Set(widgets.map((w) => w.serverId))];

  return (
    <div
      aria-hidden
      className={cn("grid gap-0.5 rounded-md bg-muted/40 p-1", className)}
      style={{
        gridTemplateColumns: `repeat(${DASHBOARD_GRID_COLUMNS}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {widgets.map((widget) => {
        const meta = widgetMeta[widget.type];
        const Icon = meta.icon;
        const server = serverNames.get(widget.serverId);
        const tint =
          SERVER_TINTS[
            serverOrder.indexOf(widget.serverId) % SERVER_TINTS.length
          ];
        return (
          <div
            key={widget.id}
            title={`${meta.label} · ${server ? stripTmTags(server) : "Unknown server"}`}
            className={cn(
              "flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-sm border",
              tint,
            )}
            style={{
              gridColumn: `${widget.x + 1} / span ${widget.w}`,
              gridRow: `${widget.y + 1} / span ${widget.h}`,
            }}
          >
            <Icon className="size-3.5 shrink-0" />
          </div>
        );
      })}
    </div>
  );
}
