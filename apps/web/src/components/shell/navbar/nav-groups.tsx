"use client";
import {
  updateGroupOrder,
  updateGroupServersOrder,
} from "@/actions/database/groups";
import IconNadeo from "@/components/icons/nadeo";
import IconTmx from "@/components/icons/tmx-svg";
import { IconButton } from "@/components/ui/hint";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useDiscordEnabled } from "@/hooks/use-discord";
import { generatePath, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { connectionRoutes, routePermissions, routes } from "@/routes";
import { UserGroup } from "@/types/auth";
import { ServerError } from "@/types/responses";
import {
  IconActivity,
  IconAdjustmentsAlt,
  IconBrandDiscord,
  IconCalendarTime,
  IconChevronDown,
  IconChevronUp,
  IconCpu,
  IconDeviceDesktop,
  IconDeviceGamepad,
  IconFileDescription,
  IconHeartbeat,
  IconHistory,
  IconKey,
  IconMap,
  IconRobot,
  IconServer,
  IconServerOff,
  IconSettings,
  IconStopwatch,
  IconUsers,
  IconWebhook,
  IconWorld,
} from "@tabler/icons-react";
import { ServerInfo } from "@tmcontrolpanel/shared";
import { Session } from "next-auth";
import { useSession } from "next-auth/react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ServerSelectItem } from "./server-select-item";

export type ServerNavSection = "main" | "config" | "automation";

export interface ServerNavItem {
  name: string;
  url: string;
  icon?: React.ElementType;
  auth?: boolean;
  needsConnection?: boolean;
  section: ServerNavSection;
  // Rendered as a sub-item under the item with this name
  parent?: string;
}

export interface ServerNavGroup {
  id: string;
  name: string;
  servers: {
    id: string;
    name: string;
    isConnected: boolean;
    isActive: boolean;
    icon?: React.ElementType;
    items?: ServerNavItem[];
  }[];
}

export function getServerGroup(
  server: ServerInfo,
  session: Session | null,
  serverId: string | null,
  options: { discord?: boolean } = {},
) {
  const serverGroup = {
    id: server.id,
    name: server.name,
    isConnected: server.isConnected,
    icon: server.isConnected ? IconServer : IconServerOff,
    isActive: serverId === server.id,
    items: [
      {
        section: "main",
        name: "Game",
        url: generatePath(routes.servers.game, {
          id: server.id,
        }),
        icon: IconDeviceGamepad,
        needsConnection: connectionRoutes.includes(routes.servers.game),
      },
      {
        section: "main",
        name: "Live",
        url: generatePath(routes.servers.live, {
          id: server.id,
        }),
        icon: IconActivity,
        needsConnection: connectionRoutes.includes(routes.servers.live),
      },
      {
        section: "main",
        name: "Players",
        url: generatePath(routes.servers.players, {
          id: server.id,
        }),
        icon: IconUsers,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.players,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.players),
      },
      {
        section: "main",
        name: "Maps",
        url: generatePath(routes.servers.maps, {
          id: server.id,
        }),
        icon: IconMap,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.maps,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.maps),
      },
      {
        section: "main",
        parent: "Maps",
        name: "TMX",
        url: generatePath(routes.servers.tmx, {
          id: server.id,
        }),
        icon: IconTmx,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.tmx,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.tmx),
      },
      {
        section: "main",
        parent: "Maps",
        name: "Nadeo",
        url: generatePath(routes.servers.nadeo, {
          id: server.id,
        }),
        icon: IconNadeo,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.nadeo,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.nadeo),
      },
      {
        section: "main",
        name: "Records",
        url: generatePath(routes.servers.records, {
          id: server.id,
        }),
        icon: IconStopwatch,
        needsConnection: connectionRoutes.includes(routes.servers.records),
      },
      {
        section: "config",
        name: "Settings",
        url: generatePath(routes.servers.settings, {
          id: server.id,
        }),
        icon: IconAdjustmentsAlt,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.settings,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.settings),
      },
      {
        section: "config",
        name: "Plugins",
        url: generatePath(routes.servers.plugins, {
          id: server.id,
        }),
        icon: IconDeviceDesktop,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.plugins,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.plugins),
      },
      {
        section: "config",
        name: "Advanced",
        url: generatePath(routes.servers.advanced, {
          id: server.id,
        }),
        icon: IconSettings,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.advanced,
          server.id,
        ),
        needsConnection: connectionRoutes.includes(routes.servers.advanced),
      },
      {
        section: "config",
        name: "Snapshots",
        url: generatePath(routes.servers.snapshots, {
          id: server.id,
        }),
        icon: IconHistory,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.snapshots,
          server.id,
        ),
        // Saved snapshots stay viewable while the server is offline
        needsConnection: false,
      },
      // Only servers with a file manager have a Files page
      ...(server.hasFileManager
        ? [
            {
              name: "Files",
              section: "config" as const,
              url: generatePath(routes.servers.files, {
                id: server.id,
              }),
              icon: IconFileDescription,
              auth: hasPermissionSync(
                session,
                routePermissions.servers.files,
                server.id,
              ),
              needsConnection: connectionRoutes.includes(routes.servers.files),
            },
          ]
        : []),
      {
        section: "automation",
        name: "Scheduled tasks",
        url: generatePath(routes.servers.scheduledTasks, {
          id: server.id,
        }),
        icon: IconCalendarTime,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.scheduledTasks,
          server.id,
        ),
        needsConnection: false,
      },
      {
        section: "automation",
        name: "Health watchdog",
        url: generatePath(routes.servers.watchdog, {
          id: server.id,
        }),
        icon: IconHeartbeat,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.watchdog,
          server.id,
        ),
        needsConnection: false,
      },
      {
        section: "automation",
        name: "Server controller",
        url: generatePath(routes.servers.controller, {
          id: server.id,
        }),
        icon: IconCpu,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.controller,
          server.id,
        ),
        needsConnection: false,
      },
      {
        section: "automation",
        name: "Status page",
        url: generatePath(routes.servers.statusPage, {
          id: server.id,
        }),
        icon: IconWorld,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.statusPage,
          server.id,
        ),
        needsConnection: false,
      },
      {
        section: "automation",
        name: "Webhooks",
        url: generatePath(routes.servers.webhooks, {
          id: server.id,
        }),
        icon: IconWebhook,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.webhooks,
          server.id,
        ),
        needsConnection: false,
      },
      ...(options.discord
        ? [
            {
              section: "automation" as const,
              name: "Discord",
              url: generatePath(routes.servers.discord, {
                id: server.id,
              }),
              icon: IconBrandDiscord,
              auth: hasPermissionSync(
                session,
                routePermissions.servers.discord,
                server.id,
              ),
              needsConnection: false,
            },
          ]
        : []),
      {
        section: "automation",
        name: "API Keys",
        url: generatePath(routes.servers.apiKeys, {
          id: server.id,
        }),
        icon: IconKey,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.apiKeys,
          server.id,
        ),
        needsConnection: false,
      },
      {
        section: "automation",
        name: "Codriver",
        url: generatePath(routes.servers.codriver, {
          id: server.id,
        }),
        icon: IconRobot,
        auth: hasPermissionSync(
          session,
          routePermissions.servers.codriver,
          server.id,
        ),
        needsConnection: false,
      },
    ] satisfies ServerNavItem[],
  };

  return serverGroup;
}

export default function NavGroups() {
  const { data: session } = useSession();
  const discord = useDiscordEnabled();

  const { servers, serverId, loading } = useServers();

  const [groups, setGroups] = useState<UserGroup[]>([]);

  useEffect(() => {
    setGroups(session?.user.groups || []);
  }, [session?.user.groups]);

  const groupsSidebarGroup: ServerNavGroup[] = useMemo(
    () =>
      groups.map((group) => ({
        id: group.id,
        name: group.name,
        servers: servers
          .filter((server) => group.servers.some((s) => s.id === server.id))
          .sort((a, b) => {
            // If no serversOrder, sort by name
            if (!group.serversOrder) {
              return a.name.localeCompare(b.name);
            }

            // Sort servers based on serversOrder in the group, if not found (-1), sort by name
            const indexA = group.serversOrder.findIndex((s) => s === a.id);
            const indexB = group.serversOrder.findIndex((s) => s === b.id);

            if (indexA === -1 && indexB === -1) {
              return a.name.localeCompare(b.name);
            }
            if (indexA === -1) return 1;
            if (indexB === -1) return -1;

            return indexA - indexB;
          })
          .map((server) =>
            getServerGroup(server, session, serverId, { discord }),
          )
          .filter((server): server is NonNullable<typeof server> => !!server),
      })) || [],
    [groups, servers, serverId, discord],
  );

  const saveGroupOrder = async (updatedGroups: UserGroup[]) => {
    try {
      const { error } = await updateGroupOrder(updatedGroups);
      if (error) {
        throw new ServerError(error, "UpdateGroupOrderError");
      }
    } catch (error) {
      toast.error("Failed to update group order", {
        description: getErrorMessage(error),
      });
    }
  };

  const saveGroupServersOrder = async (
    groupId: string,
    serversOrder: string[],
  ) => {
    try {
      const { error } = await updateGroupServersOrder(groupId, serversOrder);
      if (error) {
        throw new ServerError(error, "UpdateGroupServersOrderError");
      }
    } catch (error) {
      toast.error("Failed to update server order", {
        description: getErrorMessage(error),
      });
    }
  };

  const moveGroup = (id: string, direction: "up" | "down") => {
    const sorted = [...groups];
    const index = sorted.findIndex((g) => g.id === id);

    if (index === -1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;

    if (targetIndex < 0 || targetIndex >= sorted.length) return;

    [sorted[index], sorted[targetIndex]] = [sorted[targetIndex], sorted[index]];

    const normalized = sorted.map((g, i) => ({
      ...g,
      order: i,
    }));

    setGroups(normalized);
    saveGroupOrder(normalized);
  };

  const moveServer = (
    groupId: string,
    serverId: string,
    direction: "up" | "down",
  ) => {
    const groupIndex = groups.findIndex((g) => g.id === groupId);
    if (groupIndex === -1) return;

    const group = groups[groupIndex];
    const serversOrder = group.serversOrder || group.servers.map((s) => s.id);
    const index = serversOrder.findIndex((id) => id === serverId);

    if (index === -1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;

    if (targetIndex < 0 || targetIndex >= serversOrder.length) return;

    [serversOrder[index], serversOrder[targetIndex]] = [
      serversOrder[targetIndex],
      serversOrder[index],
    ];

    const updatedGroups = [...groups];
    updatedGroups[groupIndex] = {
      ...group,
      serversOrder,
    };

    setGroups(updatedGroups);
    saveGroupServersOrder(groupId, serversOrder);
  };

  if (loading) {
    return (
      <SidebarGroup className="group-data-[collapsible=icon]:invisible select-none">
        <SidebarGroupContent className="flex flex-col gap-2">
          <span className="sr-only" role="status">
            Loading servers
          </span>
          {/* Fixed widths; the random ones of SidebarMenuSkeleton break hydration */}
          <Skeleton className="mx-2 h-3 w-24" />
          <SidebarMenu aria-hidden>
            {["w-3/4", "w-1/2", "w-2/3"].map((width) => (
              <SidebarMenuItem
                key={width}
                className="flex h-8 items-center gap-2 px-2"
              >
                <Skeleton className="size-4 rounded-md" />
                <Skeleton className={`h-4 ${width}`} />
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  if (groupsSidebarGroup.length === 0) {
    return (
      <SidebarGroup className="group-data-[collapsible=icon]:invisible select-none">
        <SidebarGroupContent className="flex flex-col gap-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span>No groups found</span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  return groupsSidebarGroup.map((group, index) => (
    <SidebarGroup className="select-none" key={index}>
      <SidebarGroupLabel className="flex items-center justify-between">
        <span>{group.name}</span>
        <div className="flex items-center gap-1">
          <IconButton
            label="Move group up"
            delay={600}
            size="icon-xs"
            onClick={() => moveGroup(group.id, "up")}
          >
            <IconChevronUp className="w-4 h-4" />
          </IconButton>
          <IconButton
            label="Move group down"
            delay={600}
            size="icon-xs"
            onClick={() => moveGroup(group.id, "down")}
          >
            <IconChevronDown className="w-4 h-4" />
          </IconButton>
        </div>
      </SidebarGroupLabel>
      <SidebarGroupContent className="flex flex-col gap-2">
        <SidebarMenu>
          {group.servers.length === 0 ? (
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <IconServer />
                  <span>No servers in this group</span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : (
            group.servers.map((server) => (
              <ServerSelectItem
                key={server.id}
                server={server}
                onMove={(direction) =>
                  moveServer(group.id, server.id, direction)
                }
              />
            ))
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}
