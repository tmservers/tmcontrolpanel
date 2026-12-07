"use client";

import { NavActiveServer } from "@/components/shell/navbar/server-nav";
import { useSidebar } from "@/components/ui/sidebar";
import { getCurrentId } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { usePathname } from "next/navigation";

// Server whose pages fill the second sidebar; null when it isn't shown
export function useServerSidebarServer() {
  const pathname = usePathname();
  const { isMobile } = useSidebar();
  const { servers } = useServers();

  const serverId = getCurrentId(pathname);
  const server = servers.find((s) => s.id === serverId);
  return isMobile ? null : (server ?? null);
}

// Second sidebar with the open server's pages; desktop only, mobile keeps them in the main sheet
export function ServerSidebar() {
  const server = useServerSidebarServer();
  if (!server) return null;

  const status = server.isConnected ? "online" : "offline";

  return (
    <aside
      aria-label={`${server.name} pages`}
      className="sticky top-0 hidden h-svh w-52 shrink-0 flex-col pr-2 text-sidebar-foreground md:flex peer-data-[state=collapsed]:pl-2 peer-data-[state=collapsed]:pr-0"
    >
      <div className="flex min-h-0 flex-1 flex-col py-2">
        <div className="flex flex-col gap-0.5 px-4 pt-3 pb-1 select-none">
          <span className="truncate text-sm font-medium">{server.name}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              aria-hidden
              data-status={status}
              className="size-1.5 shrink-0 rounded-full data-[status=offline]:bg-destructive data-[status=online]:bg-primary"
            />
            {server.isConnected ? "Online" : "Offline"}
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <NavActiveServer />
        </div>
      </div>
    </aside>
  );
}
