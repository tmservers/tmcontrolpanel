import type * as Filemanager from "@/services/filemanager";
import { apiGet } from "./http";

export const getScripts = (
  serverId: string,
): ReturnType<typeof Filemanager.getScripts> =>
  apiGet(`/api/servers/${encodeURIComponent(serverId)}/scripts`);

export const getMatchSettings = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Filemanager.getMatchSettings> =>
  apiGet(
    `/api/servers/${encodeURIComponent(serverId)}/match-settings`,
    undefined,
    { signal },
  );
