import type {
  BuiltinCommand,
  ChatConfig,
  JukeboxEntry,
  ManialinkTheme,
  NotificationDto,
  PlayerInfo,
  PluginManifest,
  ScheduledTaskStatus,
  ThemeData,
  UiModuleOverride,
  WatchdogSettings,
  WebhookPayload,
  WebhookType,
} from "@tmcontrolpanel/shared";

// Persistence and external-service ports used by the core. Implemented in infra/, faked in tests.

export interface ServerRecord {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  password: string;
  chat: ChatConfig;
  enableHelpCommand: boolean;
  // Built-in chat commands that are off
  disabledCommands: BuiltinCommand[];
  // Store every raw callback in the event archive, when one is configured
  recordEvents: boolean;
  // Keep player chat in the database, pruned after chatLogRetentionDays
  chatLog: ChatLogSettings;
  // Resolved from the server, its groups and the default
  theme: ManialinkTheme;
  // The same settings as a preset; the Default preset when absent
  themeData?: ThemeData;
  plugins: ServerPluginRecord[];
  // Health watchdog settings; absent or null when never saved
  watchdog?: WatchdogSettings | null;
}

export interface ServerPluginRecord {
  pluginId: string;
  // Stable plugin name, e.g. "live-ranking", or the package slug
  name: string;
  enabled: boolean;
  config: unknown;
  // Installed package of a marketplace or uploaded plugin; absent for built-ins
  package?: InstalledPackageRef | null;
}

export interface InstalledPackageRef {
  versionId: string;
  version: string;
  sha256: string;
  source: "marketplace" | "upload";
  // What the admin consented to; the sandbox grants nothing beyond this
  grantedCapabilities: string[];
  // Withdrawn from the marketplace; never loaded
  yanked?: boolean;
}

// Stores raw server callbacks. Both methods are synchronous, never throw and never wait on I/O.
export interface EventArchive {
  record(serverId: string, method: string, data: unknown): void;
  // A line of our own, such as a connect marker, so gaps in the recording are visible
  mark(serverId: string, name: string, payload: object): void;
}

export interface ObjectStore {
  // Overwrites an existing object; rejects when it was not stored
  put(key: string, body: Uint8Array): Promise<void>;
}

export interface ServerRepository {
  // Non-deleted servers only
  listActiveIds(): Promise<string[]>;
  findById(serverId: string): Promise<ServerRecord | null>;
  findPlugins(serverId: string): Promise<ServerPluginRecord[]>;
  updatePluginConfig(
    serverId: string,
    pluginId: string,
    config: unknown,
  ): Promise<void>;
  setPluginEnabled(
    serverId: string,
    pluginId: string,
    enabled: boolean,
  ): Promise<void>;
}

// Saved HUD layouts, written by the panel
export interface UiModuleRepository {
  find(serverId: string, script: string): Promise<UiModuleOverride[]>;
}

export interface PluginPackageRepository {
  // The stored zip of an installed version
  loadPackage(versionId: string): Promise<Uint8Array | null>;
}

export interface PluginYank {
  slug: string;
  version: string;
  reason: string | null;
}

export interface YankedInstall {
  serverId: string;
  pluginId: string;
  name: string;
  version: string;
  reason: string | null;
}

export interface PluginCatalogRepository {
  // Marks the versions yanked, turns off every server plugin running one and returns those
  applyYanks(yanks: PluginYank[]): Promise<YankedInstall[]>;
}

export interface FirstPartyInstall {
  slug: string;
  version: string;
  // The version was new to this panel
  stored: boolean;
  // Built-in installs from before the marketplace that now run the package
  migrated: number;
  // Built-in rows that were never turned on or configured, dropped instead
  removed: number;
  // Why nothing was installed, if so
  skipped?: string;
}

// The plugins that ship with the service, stored and installed like marketplace plugins
export interface FirstPartyRepository {
  install(
    manifest: PluginManifest,
    sha256: string,
    bytes: Uint8Array,
  ): Promise<FirstPartyInstall>;
}

export interface PluginStorageUsage {
  keys: number;
  bytes: number;
}

// Key-value data of sandboxed plugins, per server
export interface PluginStorageRepository {
  get(serverId: string, pluginId: string, key: string): Promise<unknown>;
  set(
    serverId: string,
    pluginId: string,
    key: string,
    value: unknown,
    size: number,
  ): Promise<void>;
  delete(serverId: string, pluginId: string, key: string): Promise<void>;
  keys(
    serverId: string,
    pluginId: string,
    prefix: string,
    limit: number,
  ): Promise<string[]>;
  usage(serverId: string, pluginId: string): Promise<PluginStorageUsage>;
  // Size of one stored value, 0 when absent
  sizeOf(serverId: string, pluginId: string, key: string): Promise<number>;
}

export interface PluginHttpRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxResponseBytes: number;
}

export interface PluginHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

// Outbound HTTPS for plugins with an http:<host> capability; refuses private addresses
export interface PluginHttpClient {
  fetch(request: PluginHttpRequest): Promise<PluginHttpResponse>;
}

export interface PlayerRepository {
  upsertMany(players: PlayerInfo[]): Promise<void>;
  upsert(player: PlayerInfo): Promise<void>;
}

export interface MapRecord {
  id: string;
  uid: string;
  name: string;
  fileName: string;
  author: string;
  authorNickname: string;
  thumbnailUrl: string | null;
  uploadCheck: Date | null;
}

export interface NewMap {
  uid: string;
  name: string;
  fileName: string;
  author: string;
  authorNickname: string;
  authorTime: number;
  goldTime: number;
  silverTime: number;
  bronzeTime: number;
}

export interface MapMetadata {
  submitter: string;
  timestamp: Date;
  fileUrl: string;
  thumbnailUrl: string;
}

export interface MapRepository {
  findByUid(uid: string): Promise<MapRecord | null>;
  findByFileNames(fileNames: string[]): Promise<MapRecord[]>;
  create(map: NewMap, metadata: MapMetadata | null): Promise<MapRecord>;
  updateMetadata(
    mapId: string,
    metadata: MapMetadata | null,
  ): Promise<MapRecord>;
}

export interface MatchRepository {
  create(input: {
    serverId: string;
    mapId: string;
    mode: string;
  }): Promise<{ id: string }>;
}

export interface RecordInput {
  serverId: string;
  matchId: string | null;
  round: number | null;
  mapId: string;
  mapUid: string;
  login: string;
  time: number;
  checkpoints: number[];
  points?: number;
}

export interface LocalRecord {
  login: string | null;
  time: number;
  nickName: string | null;
}

export interface RecordRepository {
  // Upserts on (matchId, login, round) when both are set, inserts otherwise
  save(record: RecordInput): Promise<void>;
  // Takes a round's finishes out of the match, so a replay cannot overwrite them
  detachFinishes(matchId: string, round: number, login?: string): Promise<void>;
  // Best time on this server and on servers sharing records through a group
  findLocalRecord(
    serverId: string,
    mapUid: string,
  ): Promise<LocalRecord | null>;
  // Best time per login on servers sharing records through a group
  findPlayerRecords(
    serverId: string,
    mapUid: string,
    logins: string[],
  ): Promise<LocalRecord[]>;
  // Fastest best time per login, at most limit entries
  findTopRecords(
    serverId: string,
    mapUid: string,
    limit: number,
  ): Promise<LocalRecord[]>;
}

export interface UserRepository {
  // Creates a placeholder user so records referencing the login can be stored
  ensureExists(login: string, nickName: string): Promise<void>;
}

export interface NotificationRepository {
  // One notification per user that administers the server (direct or via group)
  createForServerAdmins(input: {
    serverId: string;
    type: string;
    message: string;
    description?: string;
  }): Promise<NotificationDto[]>;
}

export interface JukeboxStore {
  peek(serverId: string): Promise<JukeboxEntry | null>;
  pop(serverId: string): Promise<void>;
}

export interface MapMetadataProvider {
  // Nadeo map info; returns only the maps Nadeo knows about
  getMapsMetadata(uids: string[]): Promise<Map<string, MapMetadata>>;
}

export interface LeaderboardEntry {
  accountId: string;
  score: number;
}

export interface NadeoRecordsProvider {
  getWorldRecord(mapUid: string): Promise<LeaderboardEntry | null>;
  // Personal bests keyed by account id
  getPersonalBests(
    mapUid: string,
    accountIds: string[],
  ): Promise<Map<string, number>>;
  getAccountNames(accountIds: string[]): Promise<Record<string, string>>;
}

// File lists from a server's file manager, paths relative to the scripts or maps folder
export interface ServerFileLister {
  listScripts(serverId: string): Promise<string[]>;
  listMaps(serverId: string): Promise<string[]>;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  sleep(ms: number): Promise<void>;
}

// Sends exceptions to the operator's error tracker (Sentry); does nothing when none is set up
export interface ErrorReporter {
  captureException(
    error: unknown,
    context: { tags: Record<string, string>; extra?: Record<string, unknown> },
  ): void;
}

export const noopErrorReporter: ErrorReporter = { captureException() {} };

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface ScheduledTaskRecord {
  id: string;
  serverId: string;
  name: string;
  type: string;
  params: unknown;
  cron: string | null;
  intervalMinutes: number | null;
  timezone: string;
  nextRunAt: Date | null;
}

export interface ScheduledTaskRunRecord {
  taskId: string;
  serverId: string;
  name: string;
  type: string;
  status: ScheduledTaskStatus;
  scheduledFor: Date;
  startedAt: Date;
  durationMs: number;
  error: string | null;
  details: Record<string, unknown> | null;
}

export interface ScheduledTaskRepository {
  // Enabled, not deleted tasks of one server
  listEnabled(serverId: string): Promise<ScheduledTaskRecord[]>;
  // Moves nextRunAt from `expected` to `next`; false when another worker or an edit got there first
  claim(
    taskId: string,
    expected: Date | null,
    next: Date | null,
  ): Promise<boolean>;
  // Stores the last-run columns and writes the audit entry
  recordRun(run: ScheduledTaskRunRecord): Promise<void>;
}

export interface WebhookTarget {
  id: string;
  type: WebhookType;
  url: string;
  secret: string | null;
  events: string[];
  enabled: boolean;
}

export interface WebhookDeliveryJob {
  id: string;
  webhookId: string;
  serverId: string;
  attempts: number;
  payload: WebhookPayload;
}

export interface WebhookAttemptResult {
  status: "success" | "pending" | "failed";
  attempts: number;
  nextAttemptAt: Date | null;
  responseStatus: number | null;
  error: string | null;
  durationMs: number;
}

export interface ActiveGroupBan {
  groupName: string;
  reason: string;
  expiresAt: Date | null;
}

// Bans of the groups a server is in
export interface GroupBanRepository {
  // The ban that applies to the login on this server right now, if any
  findActive(
    serverId: string,
    login: string,
    now: Date,
  ): Promise<ActiveGroupBan | null>;
  // Logins among these that are banned on this server right now
  findBannedLogins(
    serverId: string,
    logins: string[],
    now: Date,
  ): Promise<Map<string, ActiveGroupBan>>;
}

export interface WatchdogEventRepository {
  append(
    serverId: string,
    type: string,
    data: Record<string, unknown>,
  ): Promise<void>;
  // Deletes this server's events older than `before`
  prune(serverId: string, before: Date): Promise<number>;
}

export interface ChatLogSettings {
  enabled: boolean;
  retentionDays: number;
}

export interface ChatLogEntry {
  login: string;
  nickName: string;
  message: string;
  // Set for a whisper to one player
  recipient?: string;
  createdAt: Date;
}

// Stored player chat of a server
export interface ChatLogRepository {
  append(serverId: string, entries: ChatLogEntry[]): Promise<void>;
  // Deletes messages created before the cutoff; returns how many
  prune(serverId: string, before: Date): Promise<number>;
}

export interface OnlinePlayer {
  login: string;
  nickName: string;
}

// Player visits per server, for playtime and first/last seen
export interface PlayerSessionRepository {
  // Ends any open session of the login first
  open(serverId: string, player: OnlinePlayer, at: Date): Promise<void>;
  close(serverId: string, login: string, at: Date): Promise<void>;
  // Ends open sessions of logins not in `online` at their lastSeenAt; opens one for each online login without one
  sync(serverId: string, online: OnlinePlayer[], at: Date): Promise<void>;
  // Moves lastSeenAt of every open session to `at`
  touch(serverId: string, at: Date): Promise<void>;
  closeAll(serverId: string, at: Date): Promise<void>;
}

// Webhook config and the delivery outbox
export interface WebhookRepository {
  // Enabled webhooks of the server and of the groups it is in
  findTargets(serverId: string): Promise<WebhookTarget[]>;
  // Also returns disabled webhooks, so the panel can test them
  findById(webhookId: string): Promise<WebhookTarget | null>;
  // Rows start as "sending", leased until leaseUntil so a sweep doesn't pick them up meanwhile
  createDeliveries(
    serverId: string,
    payload: WebhookPayload,
    webhookIds: string[],
    leaseUntil: Date,
  ): Promise<WebhookDeliveryJob[]>;
  // Due rows (pending, or sending with an expired lease) of these servers, leased atomically
  claimDue(
    serverIds: string[],
    now: Date,
    leaseUntil: Date,
    limit: number,
  ): Promise<WebhookDeliveryJob[]>;
  saveAttempt(id: string, result: WebhookAttemptResult): Promise<void>;
  // Deletes log rows created before the cutoff; returns how many
  prune(before: Date): Promise<number>;
}

export interface WebhookHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}

// POSTs to a webhook URL; refuses private addresses unless the operator allowed the host
export interface WebhookSender {
  send(request: WebhookHttpRequest): Promise<{ status: number; body: string }>;
}

// Last announced connection state per server, shared by all workers so a handover stays silent
export interface ConnectionStateStore {
  // Stores the state and returns the previous one, null when unknown
  swap(serverId: string, state: "up" | "down"): Promise<string | null>;
}
