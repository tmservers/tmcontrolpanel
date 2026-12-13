"use client";

import Jukebox from "@/components/maps/jukebox";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useJukebox, useMapList } from "@/hooks/use-server-live-reads";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

// Jukebox keeps its own state and polls the shared jukebox query, so no router refresh is needed
export default function JukeboxWidget({ serverId }: WidgetProps) {
  const jukebox = useJukebox(serverId);
  const maps = useMapList(serverId);
  useQueryErrorToast(jukebox.error, "Error fetching jukebox");
  useQueryErrorToast(maps.error, "Error fetching maps");

  if (!jukebox.data || !maps.data) {
    return <WidgetSkeleton label="Loading jukebox" />;
  }
  return (
    <Jukebox serverId={serverId} jukebox={jukebox.data} maps={maps.data} />
  );
}
