import type * as Account from "@/services/database/account";
import type * as ApiKeys from "@/services/database/api-keys";
import type * as ChatMessages from "@/services/database/chat-messages";
import type * as Discord from "@/services/database/discord-integration";
import type * as Ecircuitmania from "@/services/database/ecircuitmania";
import type * as GroupBans from "@/services/database/group-bans";
import type * as Maps from "@/services/database/maps";
import type * as Matches from "@/services/database/matches";
import type * as Notifications from "@/services/database/notifications";
import type * as OAuthGrants from "@/services/database/oauth-grants";
import type * as PlayerProfiles from "@/services/database/player-profiles";
import type * as Records from "@/services/database/records";
import type * as Roles from "@/services/database/roles";
import type * as ScheduledTasks from "@/services/database/scheduled-tasks";
import type * as ServerPlugins from "@/services/database/server-plugins";
import type * as Servers from "@/services/database/servers";
import type * as Snapshots from "@/services/database/snapshots";
import type * as Users from "@/services/database/users";
import type * as Watchdog from "@/services/database/watchdog";
import type * as Webhooks from "@/services/database/webhooks";
import type * as PublicStatus from "@/services/public-status";
import type { ServerResponse } from "@/types/responses";
import type { PublicStatus as PublicStatusPayload } from "@tmcontrolpanel/shared";
import { apiGet } from "./http";

// The database returns Date objects, so every call turns the timestamps back into Dates
const dates = { dates: true };
const server = (serverId: string) =>
  `/api/servers/${encodeURIComponent(serverId)}`;

export const getNotifications = (): ReturnType<
  typeof Notifications.getNotifications
> => apiGet("/api/notifications", undefined, dates);

export const getRolesMinimal = (): ReturnType<typeof Roles.getRolesMinimal> =>
  apiGet("/api/roles/minimal", undefined, dates);

export const getServersMinimal = (): ReturnType<
  typeof Servers.getServersMinimal
> => apiGet("/api/servers/minimal", undefined, dates);

export const getUsersByIds = (
  ids: string[],
): ReturnType<typeof Users.getUsersByIds> =>
  apiGet("/api/users/by-ids", { ids }, dates);

export const getUsersByLogins = (
  logins: string[],
): ReturnType<typeof Users.getUsersByLogins> =>
  apiGet("/api/users/by-logins", { logins }, dates);

export const searchUser = (
  search: string,
): ReturnType<typeof Users.searchUser> =>
  apiGet("/api/users/search", { search }, dates);

export const getMapByUid = (uid: string): ReturnType<typeof Maps.getMapByUid> =>
  apiGet(`/api/maps/${encodeURIComponent(uid)}`, undefined, dates);

export const getMapList = (
  serverId: string,
  count?: number,
  start: number = 0,
): ReturnType<typeof Maps.getMapList> =>
  apiGet(`${server(serverId)}/maps`, { count, start }, dates);

export const exportRecords = (
  serverId: string,
  mapUid?: string,
): ReturnType<typeof Records.exportRecords> =>
  apiGet(`${server(serverId)}/records`, { mapUid }, dates);

export const exportMatchToCSV = (
  serverId: string,
  matchId: string,
  headers?: string[],
  values?: string[],
): ReturnType<typeof Matches.exportMatchToCSV> =>
  apiGet(
    `${server(serverId)}/matches/${encodeURIComponent(matchId)}/export`,
    { headers, values },
    dates,
  );

export const exportServerPluginConfig = (
  serverId: string,
  pluginId: string,
): ReturnType<typeof ServerPlugins.exportServerPluginConfig> =>
  apiGet(
    `${server(serverId)}/plugins/${encodeURIComponent(pluginId)}/export`,
    undefined,
    dates,
  );

export const getEcmApiKey = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Ecircuitmania.getEcmApiKey> =>
  apiGet(`${server(serverId)}/ecm/api-key`, undefined, { signal });

export const getServerApiKeys = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof ApiKeys.getServerApiKeys> =>
  apiGet(`${server(serverId)}/api-keys`, undefined, { ...dates, signal });

export const getGroupApiKeys = (
  groupId: string,
  signal?: AbortSignal,
): ReturnType<typeof ApiKeys.getGroupApiKeys> =>
  apiGet(`/api/groups/${encodeURIComponent(groupId)}/api-keys`, undefined, {
    ...dates,
    signal,
  });

export const exportGroupBans = (
  groupId: string,
): ReturnType<typeof GroupBans.exportGroupBans> =>
  apiGet(`/api/groups/${encodeURIComponent(groupId)}/bans/export`);

export const getScheduledTasks = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof ScheduledTasks.getScheduledTasks> =>
  apiGet(`${server(serverId)}/scheduled-tasks`, undefined, {
    ...dates,
    signal,
  });

export const getServerWebhooks = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Webhooks.getServerWebhooks> =>
  apiGet(`${server(serverId)}/webhooks`, undefined, { ...dates, signal });

export const getServerWatchdog = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Watchdog.getServerWatchdog> =>
  apiGet(`${server(serverId)}/watchdog`, undefined, { signal });

export const getServerStatusPage = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof PublicStatus.getServerStatusPage> =>
  apiGet(`${server(serverId)}/status-page`, undefined, { signal });

// Unauthenticated public snapshot behind a status page slug
export const getPublicStatus = (
  slug: string,
  signal?: AbortSignal,
): Promise<ServerResponse<PublicStatusPayload>> =>
  apiGet(`/api/status/${encodeURIComponent(slug)}`, undefined, { signal });

export const getServerSnapshots = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Snapshots.getServerSnapshots> =>
  apiGet(`${server(serverId)}/snapshots`, undefined, { ...dates, signal });

export const getServerSnapshot = (
  serverId: string,
  snapshotId: string,
  signal?: AbortSignal,
): ReturnType<typeof Snapshots.getServerSnapshot> =>
  apiGet(
    `${server(serverId)}/snapshots/${encodeURIComponent(snapshotId)}`,
    undefined,
    { ...dates, signal },
  );

export const getServerSnapshotDiff = (
  serverId: string,
  from: string,
  to: string,
  signal?: AbortSignal,
): ReturnType<typeof Snapshots.getServerSnapshotDiff> =>
  apiGet(`${server(serverId)}/snapshots/diff`, { from, to }, { signal });

export const getSnapshotCloneTargets = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Snapshots.getSnapshotCloneTargets> =>
  apiGet(`${server(serverId)}/snapshots/clone-targets`, undefined, { signal });

export const getSnapshotClonePreview = (
  serverId: string,
  snapshot: string,
  target: string,
  signal?: AbortSignal,
): ReturnType<typeof Snapshots.getSnapshotClonePreview> =>
  apiGet(
    `${server(serverId)}/snapshots/clone-preview`,
    { snapshot, target },
    { signal },
  );

export const getGroupWebhooks = (
  groupId: string,
  signal?: AbortSignal,
): ReturnType<typeof Webhooks.getGroupWebhooks> =>
  apiGet(`/api/groups/${encodeURIComponent(groupId)}/webhooks`, undefined, {
    ...dates,
    signal,
  });

export const getWebhookDeliveries = (
  webhookId: string,
  signal?: AbortSignal,
): ReturnType<typeof Webhooks.getWebhookDeliveries> =>
  apiGet(
    `/api/webhooks/${encodeURIComponent(webhookId)}/deliveries`,
    undefined,
    { ...dates, signal },
  );

export const getRecentPlayerChat = (
  serverId: string,
  login: string,
  signal?: AbortSignal,
): ReturnType<typeof ChatMessages.getRecentPlayerChat> =>
  apiGet(
    `${server(serverId)}/players/${encodeURIComponent(login)}/chat`,
    undefined,
    { ...dates, signal },
  );

export const searchPlayers = (
  query: string,
  signal?: AbortSignal,
): ReturnType<typeof PlayerProfiles.searchPlayers> =>
  apiGet("/api/players", { q: query }, { ...dates, signal });

export const getPlayerProfile = (
  login: string,
  signal?: AbortSignal,
): ReturnType<typeof PlayerProfiles.getPlayerProfile> =>
  apiGet(`/api/players/${encodeURIComponent(login)}`, undefined, {
    ...dates,
    signal,
  });

export const getAccountDeletionImpact = (
  signal?: AbortSignal,
): ReturnType<typeof Account.getAccountDeletionImpact> =>
  apiGet("/api/account/deletion-impact", undefined, { signal });

export const getHotkeySettings = (
  signal?: AbortSignal,
): ReturnType<typeof Account.getHotkeySettings> =>
  apiGet("/api/account/hotkeys", undefined, { signal });

export const getMyApiTokens = (
  signal?: AbortSignal,
): ReturnType<typeof ApiKeys.getMyApiTokens> =>
  apiGet("/api/account/api-tokens", undefined, { ...dates, signal });

export const getApiTokenTargets = (
  signal?: AbortSignal,
): ReturnType<typeof ApiKeys.getApiTokenTargets> =>
  apiGet("/api/account/api-tokens/targets", undefined, { signal });

export const getOAuthGrants = (
  all = false,
  signal?: AbortSignal,
): ReturnType<typeof OAuthGrants.getOAuthGrants> =>
  apiGet("/api/account/oauth-grants", all ? { all: "1" } : undefined, {
    ...dates,
    signal,
  });

export const getDiscordStatus = (
  signal?: AbortSignal,
): ReturnType<typeof Discord.getDiscordStatus> =>
  apiGet("/api/discord/status", undefined, { signal });

export const getServerDiscord = (
  serverId: string,
  signal?: AbortSignal,
): ReturnType<typeof Discord.getServerDiscord> =>
  apiGet(`${server(serverId)}/discord`, undefined, { ...dates, signal });

export const getGroupDiscord = (
  groupId: string,
  signal?: AbortSignal,
): ReturnType<typeof Discord.getGroupDiscord> =>
  apiGet(`/api/groups/${encodeURIComponent(groupId)}/discord`, undefined, {
    ...dates,
    signal,
  });
