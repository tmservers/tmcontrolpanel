import * as React from "react";

import { BrandMark } from "@/components/brand-mark";
import { AppSidebarShell } from "@/components/shell/app-sidebar-shell";
import Navbar from "@/components/shell/navbar";
import { ServerSwitcher } from "@/components/shell/navbar/server-switcher";
import { SiteUser } from "@/components/shell/site-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <AppSidebarShell {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <div className="flex items-center gap-2 overflow-hidden p-2 select-none group-data-[collapsible=icon]:px-0.5">
              <BrandMark className="size-7 shrink-0" />
              <span className="text-base font-semibold text-nowrap group-data-[collapsible=icon]:hidden">
                TMControlPanel
              </span>
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
        <ServerSwitcher />
      </SidebarHeader>
      <SidebarContent className="overflow-x-hidden">
        <Navbar />
      </SidebarContent>
      <SidebarFooter>
        <SiteUser />
      </SidebarFooter>
    </AppSidebarShell>
  );
}
