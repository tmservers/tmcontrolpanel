import type * as Plugins from "@/services/plugins";
import { apiGet } from "./http";

export const getPalettePlugins = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Plugins.getPalettePlugins> =>
  apiGet(`/api/servers/${encodeURIComponent(serverId)}/plugins`, undefined, {
    signal,
  });
