"use client";

import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { useDashboardServers } from "@/hooks/use-custom-dashboards";
import { useMapByUid } from "@/hooks/use-server-live-reads";
import { cn, generatePath } from "@/lib/utils";
import { useLiveServer } from "@/providers/live-servers-provider";
import { useServers } from "@/providers/servers-provider";
import { routes } from "@/routes";
import { gameModeLabel } from "@tmcontrolpanel/shared";
import Link from "next/link";
import type { WidgetProps } from "./types";

export default function ServerStatusWidget({ serverId }: WidgetProps) {
  const { liveInfo, mapInfo } = useLiveServer(serverId);
  const viewable = useDashboardServers();
  const { servers } = useServers();
  const map = useMapByUid(mapInfo?.map ?? liveInfo?.currentMap);

  const name = viewable.data?.find((s) => s.id === serverId)?.name;
  const isConnected = servers.find((s) => s.id === serverId)?.isConnected;
  const players = liveInfo
    ? Object.values(liveInfo.players).filter((p) => p.connected).length
    : undefined;
  const mode = liveInfo
    ? liveInfo.type
      ? gameModeLabel(liveInfo.type)
      : liveInfo.mode
    : undefined;

  return (
    <div className="flex h-full flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-medium">
          {name ? <TmText text={name} /> : serverId}
        </span>
        {isConnected !== undefined && (
          <Badge variant={isConnected ? "default" : "destructive"}>
            {isConnected ? "Online" : "Offline"}
          </Badge>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Players</dt>
        <dd>{players ?? "-"}</dd>
        <dt className="text-muted-foreground">Map</dt>
        <dd className="truncate">
          {map.data ? <TmText text={map.data.name} /> : "-"}
        </dd>
        <dt className="text-muted-foreground">Mode</dt>
        <dd className="flex flex-wrap items-center gap-1">
          {mode || "-"}
          {liveInfo?.isWarmUp && <Badge variant="secondary">Warm-up</Badge>}
          {liveInfo?.isPaused && <Badge variant="secondary">Paused</Badge>}
        </dd>
      </dl>
      <Link
        href={generatePath(routes.servers.live, { id: serverId })}
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "mt-auto w-fit",
        )}
      >
        Open live page
      </Link>
    </div>
  );
}
