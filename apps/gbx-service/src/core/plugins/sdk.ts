import type {
  GameModeType,
  ManialinkTheme,
  NotificationDto,
  PlayerInfo,
  ThemeData,
} from "@tmcontrolpanel/shared";
import type { z } from "zod";
import type { ChatService } from "../chat/chat-service";
import type { CommandHandler } from "../chat/command-router";
import type { GbxConnection } from "../gbx/connection";
import type { LiveState } from "../live/live-state";
import type { Logger } from "../logger";
import type { ActionHandler } from "../manialink/action-router";
import type { ActionButton } from "../manialink/components/action-group";
import type {
  Manialink,
  ManialinkOptions,
} from "../manialink/components/manialink";
import type { Window, WindowOptions } from "../manialink/components/window";
import type { LocalRecord, MapRecord, NadeoRecordsProvider } from "../ports";
import type { MapList } from "../server/map-list";
import type { ServerEventMap } from "../server/server-events";

// Read-only view of the live state handed to plugins
export type LiveView = Pick<
  LiveState,
  | "liveInfo"
  | "activePlayers"
  | "activeMapUid"
  | "roundNumber"
  | "isReverseCup"
  | "findActivePlayer"
  | "reverseCupGetPlayerStatus"
  | "reverseCupGetPointsRepartition"
>;

export interface PluginUi {
  widget(options: ManialinkOptions): Manialink;
  window(options: WindowOptions): Window;
  addAction(button: ActionButton): void;
  removeAction(name: string): void;
  // Pages rendered elsewhere (sandboxed plugins render their own XML); destroyed on unload
  page: {
    display(id: string, xml: string, login?: string): void;
    hide(id: string, login?: string): void;
    destroy(id: string, login?: string): void;
  };
}

// Everything a plugin may use. Registrations are scoped to the plugin and undone on unload.
export interface PluginContext<Config = unknown> {
  readonly pluginId: string;
  readonly serverId: string;
  readonly log: Logger;
  readonly live: LiveView;
  // Full GBX access for built-ins; third-party plugins will get a capability-scoped client (PM-11)
  readonly gbx: GbxConnection;
  readonly chat: Pick<ChatService, "send" | "sendTo">;
  readonly ui: PluginUi;
  readonly mapList: MapList;
  readonly nadeo: NadeoRecordsProvider;
  // Capability "files:read": file manager lists, relative to the scripts or maps folder
  readonly files: { scripts(): Promise<string[]>; maps(): Promise<string[]> };

  config(): Config | null;
  serverName(): string | null;
  // Colors templates get as @theme
  theme(): ManialinkTheme;
  themeData(): ThemeData;
  // Persists a new config for this plugin and notifies the instance
  saveConfig(config: Config): Promise<void>;

  on<K extends keyof ServerEventMap>(
    event: K,
    handler: (...args: ServerEventMap[K]) => unknown,
  ): void;
  // Emits "<pluginId>:<name>" to other plugins and the service ("pluginEvent" on the bus)
  emit(name: string, payload?: unknown): void;
  command(name: string, handler: CommandHandler): void;
  action(pattern: string, handler: ActionHandler): () => void;
  // Cancelled automatically on unload
  setTimeout(fn: () => void, ms: number): () => void;
  sleep(ms: number): Promise<void>;

  players: {
    // Active player if known, otherwise fetched from the server
    get(login: string): Promise<PlayerInfo>;
    // Whether the login holds a panel admin role on this server
    isAdmin(login: string): Promise<boolean>;
  };
  maps: {
    findByUid(uid: string): Promise<MapRecord | null>;
    findByFileNames(fileNames: string[]): Promise<MapRecord[]>;
  };
  records: {
    local(mapUid: string): Promise<LocalRecord | null>;
    forPlayers(mapUid: string, logins: string[]): Promise<LocalRecord[]>;
    // Fastest best time per player, limit 1-100 (SDK 7)
    top(mapUid: string, limit: number): Promise<LocalRecord[]>;
  };
  // Reports to the operator's Sentry, tagged with the plugin and server
  captureException(
    error: unknown,
    extra?: Record<string, unknown>,
    tags?: Record<string, string>,
  ): void;
  notifyAdmins(
    message: string,
    description?: string,
  ): Promise<NotificationDto[]>;
  // Turns the plugin off for this server and tells its admins why
  disable(reason: string): Promise<void>;
  // Tells the server's admins about a problem without turning the plugin off
  warn(reason: string): Promise<void>;
  server: {
    // Raw script change without the configured chat announcement
    setScriptName(script: string): Promise<void>;
    setPaused(paused: boolean): Promise<void>;
  };
}

export interface PluginInstance {
  // Called once after load (widgets, initial state)
  start?(): unknown;
  // Called before the context is torn down
  stop?(): unknown;
  onConfigUpdate?(): unknown;
}

export interface PluginDefinition<Config = unknown> {
  // Matches plugins.name in the database
  id: string;
  // Empty means every mode
  gamemodes?: readonly GameModeType[];
  helpText?: string;
  configSchema?: z.ZodType<Config, z.ZodTypeDef, unknown>;
  // Game UI modules hidden while loaded, when `enabled` says so for the current config
  hideUiModules?: {
    modules: readonly string[];
    enabled(config: unknown): boolean;
  };
  create(ctx: PluginContext<Config>): PluginInstance;
}

export function definePlugin<Config>(
  definition: PluginDefinition<Config>,
): PluginDefinition<Config> {
  return definition;
}
