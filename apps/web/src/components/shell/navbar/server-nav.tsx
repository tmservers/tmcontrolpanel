"use client";

import { Badge } from "@/components/ui/badge";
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
import { useDiscordEnabled } from "@/hooks/use-discord";
import { cn } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import NavAdminGroups from "./nav-admin-groups";
import NavGroups, {
  getServerGroup,
  ServerNavItem,
  ServerNavSection,
} from "./nav-groups";
import { useServerSwitcher } from "./server-switcher";

const NAV_SECTIONS: { section: ServerNavSection; title?: string }[] = [
  { section: "main" },
  { section: "config", title: "Configuration" },
  { section: "automation", title: "Automation & integrations" },
];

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
  const { state, isMobile } = useSidebar();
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
    <Hint
      label={state === "collapsed" && !isMobile && !disabled ? item.name : ""}
      side="right"
    >
      <SidebarMenuSubButton
        asChild
        isActive={active}
        aria-disabled={disabled}
        className="group-data-[collapsible=icon]:flex"
      >
        {inner}
      </SidebarMenuSubButton>
    </Hint>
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
      label={`${item.name} is unavailable while the server is offline`}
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
  const discord = useDiscordEnabled();

  const server = servers.find((s) => s.id === selectedId);
  if (!server) return null;

  const items = getServerGroup(server, session, selectedId, {
    discord,
  }).items.filter((i) => i.auth || i.auth === undefined);
  const groups = NAV_SECTIONS.map((group) => ({
    ...group,
    items: items.filter((i) => i.section === group.section),
  })).filter((group) => group.items.length > 0);

  return (
    <div data-tour="server-nav">
      {groups.map(({ section, title, items }) => (
        <SidebarGroup key={section} className="select-none">
          {title && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
          <SidebarGroupContent>
            <NavItemList
              items={items}
              isConnected={server.isConnected}
              pathname={pathname}
            />
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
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
