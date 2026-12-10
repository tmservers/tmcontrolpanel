"use client";

import { NavActiveServer } from "@/components/shell/navbar/server-nav";
import { useServerSwitcher } from "@/components/shell/navbar/server-switcher";
import { useRailPeek, useSidebar } from "@/components/ui/sidebar";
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

// Second sidebar with the selected server's pages; an icon rail that widens on hover
// outside server pages. Desktop only, mobile keeps the pages in the main sheet
export function ServerSidebar() {
  const { isMobile } = useSidebar();
  const { servers } = useServers();
  const { selectedId } = useServerSwitcher();
  const rail = !useServerSidebarServer();
  const { peek, peekProps } = useRailPeek(rail);

  const server = servers.find((s) => s.id === selectedId);
  if (isMobile || !server) return null;

  const status = server.isConnected ? "online" : "offline";

  return (
    <aside
      aria-label={`${server.name} pages`}
      data-collapsible={rail && !peek ? "icon" : ""}
      data-rail={rail ? (peek ? "peek" : "rail") : undefined}
      className="group sticky top-0 z-10 hidden h-svh w-50 shrink-0 text-sidebar-foreground transition-[width] duration-200 ease-linear data-[rail]:w-12 data-[rail=peek]:z-30 md:block peer-data-[state=collapsed]:ml-2 peer-data-[state=expanded]:mr-2"
      {...peekProps}
    >
      {/* Widens over the page, so peeking doesn't shift it */}
      <div className="flex h-full w-50 flex-col overflow-hidden bg-sidebar py-2 transition-[width] duration-200 ease-linear group-data-[collapsible=icon]:w-12 group-data-[rail=peek]:shadow-2xl">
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
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto group-data-[collapsible=icon]:overflow-hidden">
          <NavActiveServer />
        </div>
      </div>
    </aside>
  );
}
