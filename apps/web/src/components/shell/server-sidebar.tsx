"use client";

import { NavActiveServer } from "@/components/shell/navbar/server-nav";
import { useServerSwitcher } from "@/components/shell/navbar/server-switcher";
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

// Server whose page icons sit next to the main sidebar; null on its own pages
export function useServerRailServer() {
  const { isMobile } = useSidebar();
  const { servers } = useServers();
  const { selectedId } = useServerSwitcher();
  const openServer = useServerSidebarServer();

  if (isMobile || openServer) return null;
  return servers.find((s) => s.id === selectedId) ?? null;
}

// Second sidebar with the selected server's pages; only icons outside server pages,
// which widen on hover while the main sidebar shrinks. Both always fit the width of one sidebar.
// Desktop only, mobile keeps the pages in the main sheet
export function ServerSidebar() {
  const {
    rail: { peek, peekProps },
  } = useServerSwitcher();
  const openServer = useServerSidebarServer();
  const railServer = useServerRailServer();

  const server = openServer ?? railServer;
  if (!server) return null;
  const rail = !openServer;

  const status = server.isConnected ? "online" : "offline";

  return (
    <aside
      aria-label={`${server.name} pages`}
      data-collapsible={rail && !peek ? "icon" : ""}
      className="group sticky top-0 hidden h-svh w-54 shrink-0 text-sidebar-foreground transition-[width] duration-200 ease-linear data-[collapsible=icon]:w-12 md:block peer-data-[state=collapsed]:ml-2 peer-data-[state=expanded]:mr-2"
      {...peekProps}
    >
      <div className="flex h-full flex-col overflow-hidden py-2">
        <div className="flex flex-col gap-0.5 px-4 pt-3 pb-1 select-none group-data-[collapsible=icon]:invisible">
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
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto group-data-[collapsible=icon]:[scrollbar-width:none]">
          <NavActiveServer />
        </div>
      </div>
    </aside>
  );
}
