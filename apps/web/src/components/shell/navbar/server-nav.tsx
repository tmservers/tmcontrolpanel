"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Hint } from "@/components/ui/hint";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { ChevronRight } from "lucide-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import NavAdminGroups from "./nav-admin-groups";
import NavGroups, {
  getServerGroup,
  ServerNavItem,
  ServerNavSection,
} from "./nav-groups";
import { useServerSwitcher } from "./server-switcher";

const AUTOMATION_OPEN_KEY = "sidebar-automation-open";

function NavLink({
  item,
  disabled,
  active,
  sub,
}: {
  item: ServerNavItem;
  disabled: boolean;
  active: boolean;
  sub?: boolean;
}) {
  const content = (
    <>
      {item.icon && <item.icon />}
      <span>{item.name}</span>
      {item.name === "Codriver" && (
        <Hint
          label="Codriver is experimental and can make mistakes"
          side="right"
        >
          <Badge variant="outline" className="ml-auto h-4 px-1 text-[10px]">
            Experimental
          </Badge>
        </Hint>
      )}
    </>
  );
  const inner = disabled ? (
    <div>{content}</div>
  ) : (
    <Link href={item.url}>{content}</Link>
  );

  const button = sub ? (
    <SidebarMenuSubButton
      asChild
      isActive={active}
      aria-disabled={disabled}
      className="group-data-[collapsible=icon]:flex"
    >
      {inner}
    </SidebarMenuSubButton>
  ) : (
    <SidebarMenuButton
      asChild
      tooltip={item.name}
      isActive={active}
      aria-disabled={disabled}
    >
      {inner}
    </SidebarMenuButton>
  );

  if (!disabled) return button;
  return (
    <Hint
      label="Unavailable while the server is offline"
      side="right"
      wrap
      className="flex w-full"
    >
      {button}
    </Hint>
  );
}

function NavItemList({
  items,
  isConnected,
  pathname,
}: {
  items: ServerNavItem[];
  isConnected: boolean;
  pathname: string;
}) {
  const names = new Set(items.map((i) => i.name));
  // Sub-items whose parent is hidden fall back to top level
  const isSub = (i: ServerNavItem) => !!i.parent && names.has(i.parent);
  const props = (i: ServerNavItem) => ({
    item: i,
    disabled: !isConnected && !!i.needsConnection,
    active: pathname.startsWith(i.url),
  });

  return (
    <SidebarMenu>
      {items
        .filter((i) => !isSub(i))
        .map((item) => {
          const children = items.filter(
            (c) => isSub(c) && c.parent === item.name,
          );
          return (
            <SidebarMenuItem key={item.name}>
              <NavLink {...props(item)} />
              {children.length > 0 && (
                <SidebarMenuSub className="group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:px-0">
                  {children.map((child) => (
                    <SidebarMenuSubItem key={child.name}>
                      <NavLink {...props(child)} sub />
                    </SidebarMenuSubItem>
                  ))}
                </SidebarMenuSub>
              )}
            </SidebarMenuItem>
          );
        })}
    </SidebarMenu>
  );
}

// Pages of the server picked in the switcher
export function NavActiveServer() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { servers } = useServers();
  const { selectedId } = useServerSwitcher();
  const [automationOpen, setAutomationOpen] = useState(false);

  useEffect(() => {
    setAutomationOpen(localStorage.getItem(AUTOMATION_OPEN_KEY) === "true");
  }, []);

  const server = servers.find((s) => s.id === selectedId);
  if (!server) return null;

  const items = getServerGroup(server, session, selectedId).items.filter(
    (i) => i.auth || i.auth === undefined,
  );
  const section = (s: ServerNavSection) => items.filter((i) => i.section === s);
  const main = section("main");
  const config = section("config");
  const automation = section("automation");
  // Never hide the page you're on inside a closed group
  const automationActive = automation.some((i) => pathname.startsWith(i.url));

  const toggleAutomation = (open: boolean) => {
    setAutomationOpen(open);
    localStorage.setItem(AUTOMATION_OPEN_KEY, String(open));
  };

  // Rows keep their height in the icon rail, so nothing moves under the cursor when it widens
  const labelClass = "group-data-[collapsible=icon]:mt-0";

  return (
    <div data-tour="server-nav">
      {main.length > 0 && (
        <SidebarGroup className="select-none">
          <SidebarGroupContent>
            <NavItemList
              items={main}
              isConnected={server.isConnected}
              pathname={pathname}
            />
          </SidebarGroupContent>
        </SidebarGroup>
      )}
      {config.length > 0 && (
        <SidebarGroup className="select-none">
          <SidebarGroupLabel className={labelClass}>
            Configuration
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <NavItemList
              items={config}
              isConnected={server.isConnected}
              pathname={pathname}
            />
          </SidebarGroupContent>
        </SidebarGroup>
      )}
      {automation.length > 0 && (
        <SidebarGroup className="select-none">
          <Collapsible
            open={automationOpen || automationActive}
            onOpenChange={toggleAutomation}
            className="group/collapsible"
          >
            <SidebarGroupLabel asChild className={labelClass}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-start gap-2 text-left text-xs font-normal"
                >
                  <span>Automation & integrations</span>
                  <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                </Button>
              </CollapsibleTrigger>
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent>
                <NavItemList
                  items={automation}
                  isConnected={server.isConnected}
                  pathname={pathname}
                />
              </SidebarGroupContent>
            </CollapsibleContent>
          </Collapsible>
        </SidebarGroup>
      )}
    </div>
  );
}

export default function ServerNav({
  showAdminGroups,
}: {
  showAdminGroups: boolean;
}) {
  const { open } = useServerSwitcher();
  const { servers, loading } = useServers();
  // Desktop shows server pages in the second sidebar instead
  const { isMobile } = useSidebar();
  // Nothing to pick from when the user has no servers
  const showList = open && (loading || servers.length > 0);

  // List stays mounted so group order and collapse state survive toggling
  return (
    <>
      <div className={cn(!showList && "hidden")}>
        <NavGroups />
        {showAdminGroups && (
          <>
            <SidebarSeparator />
            <NavAdminGroups />
          </>
        )}
      </div>
      {isMobile && <NavActiveServer />}
    </>
  );
}
