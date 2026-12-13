"use client";

import { usePageHotkeys } from "@/components/hotkeys/hotkeys-provider";
import { TmText } from "@/components/tm-text";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCustomDashboards } from "@/hooks/use-custom-dashboards";
import { routes } from "@/routes";
import {
  IconCheck,
  IconChevronDown,
  IconLayoutDashboard,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useDashboardShell } from "./dashboard-shell";

const detailPath = (id: string) =>
  routes.dashboards.detail.replace(":dashboardId", encodeURIComponent(id));

// The dashboard title, doubling as a menu to jump to another dashboard
export function DashboardSwitcher({
  currentId,
  currentName,
}: {
  currentId: string;
  currentName: string;
}) {
  const router = useRouter();
  const { dirtyRef } = useDashboardShell();
  const { data, isPending, error } = useCustomDashboards();
  // By name, so the order (and prev/next) doesn't shuffle whenever one is saved
  const dashboards = useMemo(
    () => data && [...data].sort((a, b) => a.name.localeCompare(b.name)),
    [data],
  );

  const go = (path: string) => {
    if (
      dirtyRef.current &&
      !window.confirm("Discard your unsaved layout changes?")
    ) {
      return;
    }
    router.push(path);
  };

  const step = (delta: 1 | -1) => {
    if (!dashboards) return;
    const index = dashboards.findIndex((d) => d.id === currentId);
    const n = dashboards.length;
    const next = dashboards[(((index + delta) % n) + n) % n];
    if (next && next.id !== currentId) go(detailPath(next.id));
  };
  const canStep = (dashboards?.length ?? 0) > 1;
  usePageHotkeys({
    "dashboard.prev": canStep ? () => step(-1) : undefined,
    "dashboard.next": canStep ? () => step(1) : undefined,
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="-mx-1 flex max-w-full items-center gap-1 rounded-md px-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`${currentName}, switch dashboard`}
      >
        <span className="truncate">{currentName}</span>
        <IconChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-64">
        <DropdownMenuLabel>Switch dashboard</DropdownMenuLabel>
        {isPending && (
          <DropdownMenuItem disabled>Loading dashboards…</DropdownMenuItem>
        )}
        {error && (
          <DropdownMenuItem disabled>
            Could not load dashboards
          </DropdownMenuItem>
        )}
        {dashboards?.map((dashboard) => (
          <DropdownMenuItem
            key={dashboard.id}
            onSelect={() => {
              if (dashboard.id !== currentId) go(detailPath(dashboard.id));
            }}
          >
            <span className="min-w-0 flex-1 truncate">{dashboard.name}</span>
            {dashboard.access !== "owner" && (
              <TmText
                text={dashboard.ownerName}
                className="max-w-24 truncate text-xs text-muted-foreground"
              />
            )}
            {dashboard.id === currentId && <IconCheck className="size-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => go(routes.dashboards.index)}>
          <IconLayoutDashboard className="size-4" />
          All dashboards
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
