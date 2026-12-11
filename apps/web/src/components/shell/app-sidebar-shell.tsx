"use client";

import { useServerSwitcher } from "@/components/shell/navbar/server-switcher";
import {
  useServerRailServer,
  useServerSidebarServer,
} from "@/components/shell/server-sidebar";
import { Sidebar } from "@/components/ui/sidebar";
import type * as React from "react";

// Main sidebar frame; becomes an icon rail while the server sidebar is open or widened
export function AppSidebarShell(props: React.ComponentProps<typeof Sidebar>) {
  const server = useServerSidebarServer();
  const railServer = useServerRailServer();
  const { rail } = useServerSwitcher();
  return (
    <Sidebar
      collapsible="offcanvas"
      rail={!!server || rail.peek}
      // 72 minus the server page icons and their margin
      width={railServer ? "calc(var(--spacing) * 58)" : undefined}
      {...props}
    />
  );
}
