"use client";

import { useServerSidebarServer } from "@/components/shell/server-sidebar";
import { Sidebar } from "@/components/ui/sidebar";
import type * as React from "react";

// Main sidebar frame; becomes an icon rail while the server sidebar is open
export function AppSidebarShell(props: React.ComponentProps<typeof Sidebar>) {
  const server = useServerSidebarServer();
  return <Sidebar collapsible="offcanvas" rail={!!server} {...props} />;
}
