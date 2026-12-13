import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { routes } from "@/routes";
import {
  IconLayoutDashboard,
  IconPuzzle,
  IconUsers,
} from "@tabler/icons-react";
import Link from "next/link";

// Top-level pages outside a server, in one group so they sit together
export default function NavPages({ showPlugins }: { showPlugins: boolean }) {
  return (
    <SidebarGroup className="select-none">
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Dashboards" asChild>
              <Link href={routes.dashboards.index}>
                <IconLayoutDashboard />
                <span>Dashboards</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Players" asChild>
              <Link href={routes.players}>
                <IconUsers />
                <span>Players</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {showPlugins && (
            <SidebarMenuItem data-tour="nav-plugins">
              <SidebarMenuButton tooltip="Plugins" asChild>
                <Link href={routes.plugins.index}>
                  <IconPuzzle />
                  <span>Plugins</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
