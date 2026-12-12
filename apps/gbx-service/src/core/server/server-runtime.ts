import {
  isCommandDisabled,
  MAX_CUSTOM_EVENT_BYTES,
  resolvePreset,
  type CommandResult,
  type LiveSnapshot,
  type PluginCustomEvent,
  type ScheduledTaskRunEvent,
  type ServerClient,
  type WebhookEventData,
  type WebhookEventType,
} from "@tmcontrolpanel/shared";
import { ChatLogRecorder } from "../chat/chat-log-recorder";
import { ChatService } from "../chat/chat-service";
import {
  CODRIVER_HELP,
  CodriverCommand,
  type CodriverClient,
} from "../chat/codriver-command";
import { CodriverDrafts } from "../chat/codriver-drafts";
import { CodriverWindows } from "../chat/codriver-window";
import { listCommands } from "../chat/command-catalog";
import { CommandRouter } from "../chat/command-router";
import { CommandsWindows } from "../chat/commands-windows";
import { StaffCommands, type StaffRole } from "../chat/staff-commands";
import {
  SYSTEM_COMMAND_HELP,
  SystemCommands,
  type SystemCommandServices,
} from "../chat/system-commands";
import { AppError, errorMessage } from "../errors";
import { TypedEventBus } from "../events";
import { GAME_HELP, GameWindows } from "../game/game-windows";
import { ActiveConnection } from "../gbx/active-connection";
import { parseCallback, toGbxCallback } from "../gbx/callbacks";
import type {
  GbxConnection,
  GbxSession,
  GbxSessionFactory,
} from "../gbx/connection";
import { LiveState } from "../live/live-state";
import type { Logger } from "../logger";
import { ActionRouter } from "../manialink/action-router";
import { ActionGroup } from "../manialink/components/action-group";
import { ManialinkService } from "../manialink/manialink-service";
import type { TemplateRenderer } from "../manialink/template-renderer";
import { GroupBanGuard } from "../moderation/group-ban-guard";
import { PlayerSessionTracker } from "../players/player-session-tracker";
import { createPluginContext } from "../plugins/plugin-context";
import { PluginHost } from "../plugins/plugin-host";
import type { PackageLoader } from "../plugins/sandbox/package-loader";
import type { PluginDefinition } from "../plugins/sdk";
import {
  noopErrorReporter,
  type ChatLogRepository,
  type Clock,
  type ConnectionStateStore,
  type ErrorReporter,
  type EventArchive,
  type GroupBanRepository,
  type JukeboxStore,
  type MapMetadataProvider,
  type MapRepository,
  type MatchRepository,
  type NadeoRecordsProvider,
  type NotificationRepository,
  type PlayerRepository,
  type PlayerSessionRepository,
  type RecordRepository,
  type ScheduledTaskRepository,
  type ServerFileLister,
  type ServerRecord,
  type ServerRepository,
  type UiModuleRepository,
  type UserRepository,
  type WatchdogEventRepository,
} from "../ports";
import { ServerNotifier } from "../webhooks/server-notifier";
import type { PanelEventEmitter } from "../webhooks/webhook-dispatcher";
import { ConnectionSupervisor } from "./connection-supervisor";
import { GameEventHandler } from "./game-event-handler";
import { Jukebox } from "./jukebox";
import { LiveSync } from "./live-sync";
import { MapCatalog } from "./map-catalog";
import { MapList } from "./map-list";
import { MatchRecorder } from "./match-recorder";
import { runScheduledAction } from "./scheduled-actions";
import { ServerAdmins } from "./server-admins";
import { ServerCommands } from "./server-commands";
import type { ServerEventMap } from "./server-events";
import { TaskScheduler } from "./task-scheduler";
import { UiModules } from "./ui-modules";
import {
  Watchdog,
  watchdogHistory,
  type WatchdogRecoveryClient,
} from "./watchdog";

// Shared, server-independent dependencies; one set per process
export interface RuntimeDependencies {
  log: Logger;
  // Version shown in the connect notice
  controller?: string;
  clock: Clock;
  sessionFactory: GbxSessionFactory;
  renderer: TemplateRenderer;
  plugins: PluginDefinition<any>[];
  // Runs marketplace and uploaded plugins; without it only built-ins load
  packages?: PackageLoader;
  servers: ServerRepository;
  players: PlayerRepository;
  users: UserRepository;
  maps: MapRepository;
  matches: MatchRepository;
  records: RecordRepository;
  notifications: NotificationRepository;
  jukebox: JukeboxStore;
  mapMetadata: MapMetadataProvider;
  nadeo: NadeoRecordsProvider;
  // File manager lists for the files:read capability
  files?: ServerFileLister;
  // Where plugins' captureException goes; reports are dropped without it
  errors?: ErrorReporter;
  connectTimeoutMs?: number;
  retryDelayMs?: number;
  maxRetries?: number;
  initialConnectWindowMs?: number;
  slowRetryDelayMs?: number;
  systemCommands?: SystemCommandServices;
  // Forwards /co to the panel; without it /co says Codriver is not set up
  codriver?: CodriverClient;
  // Keeps the raw callbacks of servers that have recording on
  archive?: EventArchive;
  // Scheduled tasks are off without it
  scheduledTasks?: ScheduledTaskRepository;
  // Hook point for task-run events, e.g. webhooks
  onTaskRun?: (event: ScheduledTaskRunEvent) => void | Promise<void>;
  // Webhook events; only runtimes that hold the server's lease exist, so only they emit
  events?: PanelEventEmitter;
  connectionStates?: ConnectionStateStore;
  // Saved HUD layouts; without it nothing is reapplied
  uiModules?: UiModuleRepository;
  // Group bans are not enforced without it
  groupBans?: GroupBanRepository;
  // Stored player chat; without it chat is never kept
  chatLog?: ChatLogRepository;
  // Player visits; without it playtime and first/last seen aren't recorded
  playerSessions?: PlayerSessionRepository;
  // Health watchdog recovery through the panel; without it the watchdog only notifies
  watchdogRecovery?: WatchdogRecoveryClient;
  // Keeps watchdog events for the public API; without it nothing is recorded
  watchdogEvents?: WatchdogEventRepository;
  watchdogTickMs?: number;
}

const API_VERSION = "2023-04-24";
const COMMANDS_HELP = {
  commands: "lists every command and the plugin it belongs to",
};

type ConnectionTarget = Pick<
  ServerRecord,
  "host" | "port" | "user" | "password"
>;

function sameTarget(a: ConnectionTarget, b: ConnectionTarget): boolean {
  return (
    a.host === b.host &&
    a.port === b.port &&
    a.user === b.user &&
    a.password === b.password
  );
}

const NOTICE_PREFIX = "$<$0c6TMControlPanel$>: ";
// A goodbye message must not hold up a handover
const NOTICE_TIMEOUT_MS = 1000;
const PLUGIN_WARNING_INTERVAL_MS = 10 * 60_000;

// Everything TMControlPanel runs for one dedicated server
export class ServerRuntime {
  readonly events: TypedEventBus<ServerEventMap>;
  readonly state = new LiveState();
  readonly gbx: GbxConnection;
  readonly commands: ServerCommands;
  readonly manialinks: ManialinkService;
  readonly plugins: PluginHost;
  readonly uiModules: UiModules;

  private readonly log: Logger;
  private readonly chatCommands: CommandRouter;
  private readonly chat: ChatService;
  private readonly codriverWindows: CodriverWindows | null;
  private readonly gameWindows: GameWindows;
  private readonly commandsWindows: CommandsWindows;
  private readonly liveSync: LiveSync;
  private readonly handler: GameEventHandler;
  private readonly supervisor: ConnectionSupervisor;
  private readonly scheduler: TaskScheduler | null;
  private readonly banGuard: GroupBanGuard | null;
  private readonly chatLog: ChatLogRecorder | null;
  private readonly playerSessions: PlayerSessionTracker | null;
  private readonly watchdog: Watchdog;
  // An admin disconnected or stopped reconnecting; the watchdog leaves the server alone
  private manualOffline = false;
  private session: GbxSession | null = null;
  private connected = false;
  private readonly pluginWarnings = new Map<
    string,
    { at: number; suppressed: number }
  >();
  private connectedAt: number | null = null;
  private disposing = false;
  private readonly notifier: ServerNotifier | null;
  private recordEvents = false;
  private name: string | null = null;
  // Details of the last connection attempt, whether or not it succeeded
  private attemptedTarget: ConnectionTarget | null = null;
  // Added to the next "connected" chat message, e.g. that this worker took over after a crash
  private connectNote: string | null = null;

  constructor(
    readonly serverId: string,
    private readonly deps: RuntimeDependencies,
  ) {
    const { clock, renderer } = deps;
    const log = deps.log.child({ serverId });
    const state = this.state;
    this.log = log;
    this.events = new TypedEventBus<ServerEventMap>(log);
    const bus = this.events;

    const notifier = deps.events
      ? new ServerNotifier({
          serverId,
          serverName: () => this.name,
          bus,
          state,
          events: deps.events,
          connections: deps.connectionStates,
          disposing: () => this.disposing,
          log,
        })
      : null;
    this.notifier = notifier;

    const gbx = new ActiveConnection(
      () => this.session,
      notifier
        ? (method, params) => notifier.gbxCall(method, params)
        : undefined,
    );
    this.gbx = gbx;

    const chat = new ChatService(gbx, state, log);
    this.chat = chat;
    const actions = new ActionRouter(log);
    this.manialinks = new ManialinkService(gbx, log);
    const manialinkDeps = {
      renderer,
      manialinks: this.manialinks,
      actions,
      theme: () => state.theme,
      themeData: () => state.themeData,
    };
    const actionGroup = new ActionGroup(manialinkDeps);
    const admins = new ServerAdmins(
      serverId,
      deps.systemCommands
        ? (id, login) => deps.systemCommands!.isAdmin(id, login)
        : null,
      clock,
      log,
    );
    admins.onChange((logins) => actionGroup.setAdmins(logins));
    const mapList = new MapList(gbx, log);
    const catalog = new MapCatalog(deps.maps, deps.mapMetadata, clock, log);

    const recorder = new MatchRecorder({
      serverId,
      state,
      gbx,
      matches: deps.matches,
      records: deps.records,
      users: deps.users,
      syncMap: () => this.liveSync.syncMap(),
      log,
      onServerRecord: notifier
        ? (record) => notifier.serverRecord(record)
        : undefined,
    });
    this.liveSync = new LiveSync({
      gbx,
      state,
      bus,
      players: deps.players,
      catalog,
      recorder,
      log,
    });
    this.commands = new ServerCommands({
      gbx,
      state,
      bus,
      chat,
      mapList,
      recorder,
      log,
    });

    const systemCommands = new SystemCommands({
      serverId,
      state,
      gbx,
      clock,
      log,
      reply: (login, message) => chat.sendTo(login, message),
      connected: () => this.connected,
      connectedAt: () => this.connectedAt,
      loadedPlugins: () => this.plugins.loadedIds(),
      services: deps.systemCommands,
    });

    // Not cached, so a role removed in the panel stops working on the next command
    const staffRole = async (login: string): Promise<StaffRole | null> => {
      const services = deps.systemCommands;
      if (!services?.staffRole || !login) return null;
      try {
        return await services.staffRole(serverId, login);
      } catch (error) {
        log.warn({ err: error, login }, "Staff role lookup failed");
        return null;
      }
    };
    const staffCommands = new StaffCommands({
      gbx,
      state,
      log,
      role: staffRole,
      setPaused: (paused) => this.commands.setPaused(paused),
      reply: (login, message) => chat.sendTo(login, message),
      broadcast: (message) => chat.send(message),
    });

    // /co+ in chat and Add in the window build the same draft
    const codriverDrafts = new CodriverDrafts(() => clock.now());
    const codriverWindows = deps.codriver
      ? new CodriverWindows({
          serverId,
          client: deps.codriver,
          deps: manialinkDeps,
          actionGroup,
          drafts: codriverDrafts,
          log,
        })
      : null;
    this.codriverWindows = codriverWindows;
    const gameWindows = new GameWindows({
      serverId,
      gbx,
      actions,
      actionGroup,
      deps: manialinkDeps,
      isAdmin: (login) => admins.isAdmin(login),
      files: deps.files ?? null,
      log,
      now: () => clock.now(),
    });
    this.gameWindows = gameWindows;
    const codriver = new CodriverCommand({
      serverId,
      log,
      client: deps.codriver ?? null,
      reply: (login, message) => chat.sendTo(login, message),
      drafts: codriverDrafts,
      open: codriverWindows
        ? (login) => codriverWindows.open(login)
        : undefined,
    });

    const extraHelp = () => ({
      ...GAME_HELP,
      ...COMMANDS_HELP,
      ...(deps.codriver ? CODRIVER_HELP : {}),
    });
    const isDisabled = (command: string) =>
      isCommandDisabled(state.disabledCommands, command);
    const commandsWindows = new CommandsWindows({
      deps: manialinkDeps,
      actions,
      log,
      entries: async (login) =>
        listCommands({
          native: {
            help: "lists native commands and plugins, or a plugin's help",
            version: "shows the control panel app version",
            ...SYSTEM_COMMAND_HELP,
            ...extraHelp(),
          },
          plugins: commandRouter.list(),
          pluginName: (id) =>
            state.plugins.find((plugin) => plugin.pluginId === id)?.name ?? id,
          role: await staffRole(login),
          isDisabled,
        }),
    });
    this.commandsWindows = commandsWindows;

    const commandRouter = new CommandRouter(
      log,
      (login, message) => chat.sendTo(login, message),
      () => ({ enabled: state.enableHelpCommand, provider: this.plugins }),
      async (name, login, args) => {
        // "//skip" parses as "/skip"
        if (name.startsWith("/"))
          return staffCommands.dispatch(name.slice(1), args, login);
        if (name === "game") {
          await gameWindows.open(login);
          return true;
        }
        if (name === "commands") {
          await commandsWindows.open(login);
          return true;
        }
        return (
          (await codriver.dispatch(name, args, login)) ||
          systemCommands.dispatch(name, login)
        );
      },
      extraHelp,
      isDisabled,
    );

    this.chatCommands = commandRouter;

    this.plugins = new PluginHost(
      deps.plugins,
      (definition, record) =>
        createPluginContext(
          {
            serverId,
            serverName: () => this.name,
            log,
            state,
            bus,
            gbx,
            chat,
            commands: commandRouter,
            serverCommands: this.commands,
            actions,
            manialinkDeps,
            actionGroup,
            admins,
            mapList,
            catalog,
            records: deps.records,
            servers: deps.servers,
            notifications: deps.notifications,
            nadeo: deps.nadeo,
            files: deps.files ?? null,
            clock,
            manialinks: this.manialinks,
            errors: deps.errors ?? noopErrorReporter,
            disablePlugin: (pluginId, name, reason) =>
              this.disablePlugin(pluginId, name, reason),
            warnPlugin: (pluginId, name, reason) =>
              this.warnPlugin(pluginId, name, reason),
          },
          definition,
          record,
        ),
      log,
      async (record) => (deps.packages ? deps.packages.resolve(record) : null),
      (pluginId, error) =>
        notifier?.pluginCrashed(pluginId, errorMessage(error)),
      () => void this.uiModules.setPluginHidden(this.plugins.hiddenUiModules()),
    );

    this.handler = new GameEventHandler({
      gbx,
      state,
      bus,
      chat,
      commands: commandRouter,
      actions,
      players: deps.players,
      liveSync: this.liveSync,
      recorder,
      jukebox: new Jukebox(serverId, deps.jukebox, gbx, log),
      clock,
      log,
      onMapLoaded: notifier ? (map) => notifier.mapLoaded(map) : undefined,
    });

    bus.on("playerConnect", (player) =>
      Promise.all([
        this.manialinks.onPlayerConnect(player.login),
        admins.playerConnected(player.login),
      ]),
    );
    bus.on("playerList", (players) =>
      admins.sync(players.map((player) => player.login)),
    );
    bus.on("playerDisconnect", (login) => {
      admins.playerDisconnected(login);
      this.codriverWindows?.forget(login);
      gameWindows.forget(login);
      commandsWindows.forget(login);
      this.manialinks.onPlayerDisconnect(login);
    });
    bus.on("modeChange", () => this.syncPlugins(false));
    bus.on("modeChange", () => gameWindows.refresh());
    bus.on("beginMap", () => gameWindows.refresh());

    this.banGuard = deps.groupBans
      ? new GroupBanGuard({
          serverId,
          repo: deps.groupBans,
          gbx,
          clock,
          log: log.child({ module: "group-bans" }),
        })
      : null;
    bus.on("playerConnect", (player) =>
      this.banGuard?.checkPlayer(player.login),
    );
    // Players already on the server when the controller connects
    bus.on("playerList", (players) =>
      this.banGuard?.checkPlayers(players.map((player) => player.login)),
    );

    this.chatLog = deps.chatLog
      ? new ChatLogRecorder({
          serverId,
          repo: deps.chatLog,
          clock,
          log: log.child({ module: "chat-log" }),
        })
      : null;
    // Uid 0 is the server's own echo; panel messages are recorded with their sender instead
    bus.on("playerChat", (chat) => {
      if (chat.PlayerUid !== 0) {
        this.chatLog?.record(chat.Login, chat.Name, chat.Text);
      }
    });

    const sessions = deps.playerSessions
      ? new PlayerSessionTracker({
          serverId,
          repo: deps.playerSessions,
          clock,
          log: log.child({ module: "player-sessions" }),
        })
      : null;
    this.playerSessions = sessions;
    bus.on("playerConnect", (player) =>
      sessions?.connect({ login: player.login, nickName: player.nickName }),
    );
    bus.on("playerDisconnect", (login) => sessions?.disconnect(login));
    bus.on("playerList", (players) =>
      sessions?.sync(
        players.map((p) => ({ login: p.login, nickName: p.nickName })),
      ),
    );
    bus.on("disconnect", () => sessions?.connectionLost());

    this.scheduler = deps.scheduledTasks
      ? new TaskScheduler({
          serverId,
          tasks: deps.scheduledTasks,
          clock,
          log: log.child({ module: "tasks" }),
          execute: (action, scheduledFor) =>
            runScheduledAction(
              {
                gbx,
                commands: this.commands,
                connected: () => this.connected,
              },
              action,
              scheduledFor,
            ),
          onRun: async (run) => {
            notifier?.taskRan(run);
            await deps.onTaskRun?.(run);
          },
        })
      : null;
    this.uiModules = new UiModules({
      serverId,
      gbx,
      clock,
      log,
      repository: deps.uiModules,
    });
    // The mode resets its UI modules when it reloads, so the saved layout goes back on
    bus.on("connect", () => this.uiModules.reapply());
    bus.on("modeChange", () => {
      this.uiModules.forgetApiVersion();
      return this.uiModules.reapply();
    });
    bus.on("startMap", () => this.uiModules.reapply());

    this.watchdog = new Watchdog({
      serverId,
      clock,
      log,
      recovery: deps.watchdogRecovery,
      history: deps.watchdogEvents
        ? watchdogHistory(deps.watchdogEvents, serverId, clock)
        : undefined,
      tickMs: deps.watchdogTickMs,
      emit: (type, data) => deps.events?.emit(serverId, this.name, type, data),
      probe: {
        connected: () => this.connected,
        manuallyOffline: () => this.manualOffline,
        ping: (timeoutMs) => this.ping(timeoutMs),
        callScript: (method, ...params) =>
          this.gbx.callScript(method, ...params),
        playerCount: () => state.activePlayers.length,
        reconnect: () => this.supervisor.triggerNow(),
      },
    });
    bus.on("connect", () => this.watchdog.connected());

    this.supervisor = new ConnectionSupervisor({
      connect: () => this.connectOnce(),
      clock,
      log,
      retryDelayMs: deps.retryDelayMs,
      maxRetries: deps.maxRetries,
      initialConnectWindowMs: deps.initialConnectWindowMs,
      slowRetryDelayMs: deps.slowRetryDelayMs,
      onReconnectScheduled: (at) => bus.emit("reconnect", "try", at),
      onReconnectStopped: () => bus.emit("reconnect", "stop", null),
    });
  }

  get isConnected(): boolean {
    return this.connected;
  }

  get serverName(): string | null {
    return this.name;
  }

  status(): ServerClient {
    const reconnectAt = this.supervisor.reconnectAt;
    return {
      serverId: this.serverId,
      name: this.name ?? "Unknown Server",
      isConnected: this.connected,
      isReconnecting: reconnectAt !== null,
      reconnectingAt: reconnectAt,
      connectedAt: this.connectedAt,
    };
  }

  snapshot(): LiveSnapshot {
    return {
      liveInfo: this.state.liveInfo,
      activePlayers: this.state.activePlayers,
      activeMap: this.state.activeMapUid,
    };
  }

  start(): Promise<boolean> {
    // Runs from the moment this worker owns the server; tasks fail while it's offline
    this.scheduler?.start();
    this.manualOffline = false;
    this.watchdog.start();
    return this.supervisor.start();
  }

  acknowledgeWatchdog(): "acknowledged" | "already" | "none" {
    return this.watchdog.acknowledge();
  }

  reconnect(): Promise<boolean> {
    this.manualOffline = false;
    return this.supervisor.triggerNow();
  }

  stopReconnect(): void {
    this.manualOffline = true;
    this.supervisor.stop();
  }

  // Manual disconnect: stays offline until reconnect() is called
  async disconnect(
    reason = "Disconnected by an admin, chat commands and widgets are off until it reconnects",
  ): Promise<void> {
    this.manualOffline = true;
    this.supervisor.stop();
    await this.closeSession(reason);
  }

  recordPanelChat(
    login: string,
    nickName: string,
    message: string,
    recipient?: string,
  ): void {
    this.chatLog?.record(login, nickName, message, recipient);
  }

  async dispose(reason?: string): Promise<void> {
    this.scheduler?.stop();
    this.watchdog.stop();
    await this.chatLog?.stop();
    this.disposing = true;
    this.supervisor.stop();
    await this.closeSession(reason);
    await this.playerSessions?.stop();
    this.events.clear();
  }

  // Shown in chat with the connect message, or straight away when already connected
  setConnectNote(note: string): void {
    if (this.connected) void this.notice(note);
    else this.connectNote = note;
  }

  private async notice(text: string): Promise<void> {
    try {
      await Promise.race([
        this.chat.send(NOTICE_PREFIX + text),
        new Promise((resolve) => setTimeout(resolve, NOTICE_TIMEOUT_MS)),
      ]);
    } catch (error) {
      this.log.debug({ err: errorMessage(error) }, "Could not send notice");
    }
  }

  // Runs a plugin's chat command for the panel, as if `login` typed it; false when the
  // plugin isn't loaded or has no such command
  runPluginCommand(
    pluginId: string,
    command: string,
    args: string[],
    login: string,
  ): Promise<boolean> {
    return this.chatCommands.runAs(pluginId, command, args, login);
  }

  async executeCommand(
    command: string,
    params: string[],
    login: string,
  ): Promise<CommandResult> {
    this.assertConnected();
    const start = performance.now();
    const { result, messages, messagesTruncated } =
      await this.chat.captureCommand(login, () =>
        this.chatCommands.executeDetailed(command, params, login),
      );
    return {
      command: command.toLowerCase(),
      login,
      ...result,
      messages,
      messagesTruncated,
      outputComplete: result.source !== "plugin" && !messagesTruncated,
      durationMs: Math.round(performance.now() - start),
    };
  }

  // Delivers an event from the panel (e.g. "codriver:action") to this server's plugins, the
  // same way plugin events are: as a JSON copy, after the current call returns
  emitPluginEvent(event: PluginCustomEvent): void {
    const json = JSON.stringify(event.payload ?? null);
    if (Buffer.byteLength(json, "utf8") > MAX_CUSTOM_EVENT_BYTES) {
      throw new AppError(
        "BadRequest",
        `Event payloads may be at most ${MAX_CUSTOM_EVENT_BYTES / 1024} KB`,
      );
    }
    const copy: PluginCustomEvent = { ...event, payload: JSON.parse(json) };
    queueMicrotask(() => this.events.emit("pluginEvent", copy));
  }

  // Publishes a panel event (webhooks) for this server; the entry point for other features
  emitPanelEvent(type: WebhookEventType, data: Record<string, unknown>): void {
    this.deps.events?.emit(
      this.serverId,
      this.name,
      type,
      data as WebhookEventData[typeof type],
    );
  }

  async reloadPlugins(): Promise<void> {
    this.assertConnected();
    await this.plugins.reload(this.state.plugins, this.state.liveInfo.type);
  }

  // A plugin broke its limits or was yanked: turn it off for this server and tell the admins
  async disablePlugin(
    pluginId: string,
    name: string,
    reason: string,
  ): Promise<void> {
    await this.deps.servers.setPluginEnabled(this.serverId, pluginId, false);
    this.notifier?.pluginDisabled(name, reason);
    try {
      const notifications = await this.deps.notifications.createForServerAdmins(
        {
          serverId: this.serverId,
          type: "pluginDisabled",
          message: `Plugin ${name} was turned off on ${this.name ?? "the server"}`,
          description: reason,
        },
      );
      this.events.emit("adminCommand", notifications);
    } catch (error) {
      this.log.error(
        { err: error, pluginId: name },
        "Failed to notify admins about a disabled plugin",
      );
    }
    await this.refreshPlugins();
  }

  // A plugin hit a soft limit: tell the admins, at most once per plugin every 10 minutes
  async warnPlugin(
    pluginId: string,
    name: string,
    reason: string,
  ): Promise<void> {
    const now = this.deps.clock.now();
    const last = this.pluginWarnings.get(pluginId);
    if (last && now - last.at < PLUGIN_WARNING_INTERVAL_MS) {
      last.suppressed += 1;
      return;
    }
    const suppressed = last?.suppressed ?? 0;
    this.pluginWarnings.set(pluginId, { at: now, suppressed: 0 });
    try {
      const notifications = await this.deps.notifications.createForServerAdmins(
        {
          serverId: this.serverId,
          type: "pluginWarning",
          message: `Plugin ${name} is running slowly on ${this.name ?? "the server"}`,
          description:
            suppressed > 0
              ? `${reason}. ${suppressed} more since the last warning.`
              : reason,
        },
      );
      this.events.emit("adminCommand", notifications);
    } catch (error) {
      this.log.error(
        { err: error, pluginId: name },
        "Failed to warn admins about a plugin",
      );
    }
  }

  // server_plugins changed in the database
  // group_bans changed: kick connected players that are banned now
  async refreshBans(): Promise<void> {
    if (!this.connected || !this.banGuard) return;
    await this.banGuard.checkPlayers(
      this.state.activePlayers.map((player) => player.login),
    );
  }

  async refreshWatchdog(): Promise<void> {
    const record = await this.deps.servers.findById(this.serverId);
    if (record) this.watchdog.configure(record.watchdog ?? null);
  }

  refreshTasks(): Promise<void> {
    return this.scheduler?.refresh() ?? Promise.resolve();
  }

  async refreshPlugins(): Promise<void> {
    this.state.plugins = await this.deps.servers.findPlugins(this.serverId);
    if (this.connected) await this.syncPlugins(true);
  }

  // servers row changed. Only new connection details restart the connection; any other edit must not
  // undo a manual disconnect or revive a server whose retries were stopped.
  async applyServerUpdate(): Promise<void> {
    const record = await this.deps.servers.findById(this.serverId);
    if (!record) return;

    this.name = record.name;
    this.state.enableHelpCommand = record.enableHelpCommand;
    this.state.disabledCommands = record.disabledCommands;
    this.setRecording(record.recordEvents);
    this.chatLog?.configure(record.chatLog);
    this.watchdog.configure(record.watchdog ?? null);
    await this.refreshChatConfig(record.chat);
    await this.refreshTheme(record.theme, record.themeData);

    // No attempt yet: the one that is about to run reads this record anyway
    if (!this.attemptedTarget || sameTarget(this.attemptedTarget, record))
      return;

    this.log.info("Connection details changed, reconnecting");
    // Not awaited: the caller does not need to wait for the game server
    void this.restart();
  }

  // The stored chat config changed (saved while the service could not be reached, for instance)
  private async refreshChatConfig(chat: ServerRecord["chat"]): Promise<void> {
    const previous = this.state.chat;
    this.state.chat = chat;

    if (
      !this.connected ||
      !previous ||
      previous.manualRouting === chat.manualRouting
    )
      return;
    try {
      await this.gbx.call("ChatEnableManualRouting", chat.manualRouting);
    } catch (error) {
      this.log.error({ err: error }, "Failed to apply manual chat routing");
    }
  }

  // Plugins reload to pick up the new theme; core pages are re-rendered in place
  private async refreshTheme(
    theme: ServerRecord["theme"],
    themeData: ServerRecord["themeData"],
  ): Promise<void> {
    const data = themeData ?? resolvePreset("default");
    if (
      JSON.stringify([theme, data]) ===
      JSON.stringify([this.state.theme, this.state.themeData])
    )
      return;
    this.state.theme = theme;
    this.state.themeData = data;
    if (!this.connected) return;
    try {
      await this.plugins.reload(this.state.plugins, this.state.liveInfo.type);
    } catch (error) {
      this.log.error(
        { err: error },
        "Failed to reload plugins for the new theme",
      );
    }
    await this.manialinks.rerenderAll();
  }

  private async restart(): Promise<void> {
    try {
      await this.disconnect();
      await this.start();
    } catch (error) {
      this.log.error(
        { err: error },
        "Failed to reconnect after the connection details changed",
      );
    }
  }

  // A cheap call that a hung server never answers
  private async ping(timeoutMs: number): Promise<void> {
    let timer: unknown = null;
    const timeout = new Promise<never>((_, reject) => {
      timer = this.deps.clock.setTimeout(
        () => reject(new Error(`No answer within ${timeoutMs}ms`)),
        timeoutMs,
      );
    });
    try {
      await Promise.race([this.gbx.call("GetStatus"), timeout]);
    } finally {
      this.deps.clock.clearTimeout(timer);
    }
  }

  private assertConnected(): void {
    if (!this.connected) {
      throw new AppError("ServerNotConnected", "Server is not connected");
    }
  }

  private syncPlugins(updateConfigs: boolean): Promise<void> {
    return this.plugins.sync(
      this.state.plugins,
      this.state.liveInfo.type,
      updateConfigs,
    );
  }

  private async connectOnce(): Promise<void> {
    const server = await this.deps.servers.findById(this.serverId);
    if (!server) {
      throw new AppError("ServerNotFound", `Server ${this.serverId} not found`);
    }
    this.name = server.name;
    this.attemptedTarget = server;
    // Before connecting, so retention also runs for a server that stays offline
    this.chatLog?.configure(server.chatLog);
    this.watchdog.configure(server.watchdog ?? null);

    // A fresh session per attempt, so listeners never pile up across reconnects
    const session = this.deps.sessionFactory();
    await session.connect(
      server.host,
      server.port,
      this.deps.connectTimeoutMs ?? 3000,
    );

    try {
      await session.call("Authenticate", server.user, server.password);
    } catch (error) {
      await session.disconnect().catch(() => undefined);
      throw new AppError(
        "GbxCallFailed",
        "Failed to authenticate with GBX server",
        {
          cause: error,
        },
      );
    }

    this.session = session;
    session.onDisconnect(() => void this.onSessionLost(session));

    try {
      await this.initialize(server, session);
    } catch (error) {
      this.log.error({ err: error }, "Failed to initialize GBX session");
      this.markRecording("Disconnected");
      this.session = null;
      await session.disconnect().catch(() => undefined);
      throw error;
    }

    this.connected = true;
    this.connectedAt = this.deps.clock.now();
    this.log.info({ name: server.name }, "Connected to GBX server");
    this.events.emit("connect");
    const note = this.connectNote;
    this.connectNote = null;
    const about = this.deps.controller ? ` (${this.deps.controller})` : "";
    void this.notice(`Connected${about}.${note ? ` ${note}` : ""}`);
    // Pages were cleared for the new session; plugins add their buttons as they load
    this.codriverWindows?.showButton();
    this.gameWindows.showButton();

    await this.syncPlugins(false);
  }

  private async initialize(
    server: ServerRecord,
    session: GbxSession,
  ): Promise<void> {
    this.recordEvents = server.recordEvents;
    this.markRecording("Connected");
    this.archiveCallbacks(session);

    await session.call("SetApiVersion", API_VERSION);
    await session.call("EnableCallbacks", true);
    await session.callScript("XmlRpc.EnableCallbacks", "true");
    await session.callScript(
      "Trackmania.Event.SetCurRaceCheckpointsMode",
      "always",
    );

    this.state.reset();
    this.uiModules.resetSession();
    this.manialinks.clear();

    this.state.chat = await this.applyChatRouting(server.chat, session);
    this.state.enableHelpCommand = server.enableHelpCommand;
    this.state.disabledCommands = server.disabledCommands;
    this.state.theme = server.theme;
    this.state.themeData = server.themeData ?? resolvePreset("default");
    this.state.plugins = server.plugins;

    // Callbacks start before the sync below has loaded the map and players, so hold them
    // until it finishes; otherwise early finishes are dropped as "no active map"
    let queued: [string, unknown][] | null = [];
    // Late callbacks from a replaced session must not touch the new state
    session.onCallback((method, data) => {
      if (session !== this.session) return;
      if (queued) queued.push([method, data]);
      else this.onCallback(method, data);
    });

    await this.liveSync.syncMap();
    await this.liveSync.syncLiveInfo();

    const held = queued;
    queued = null;
    for (const [method, data] of held) this.onCallback(method, data);
  }

  // EvoSC and MiniControl claim chat routing for themselves; the panel connects without it
  private async applyChatRouting(
    chat: ServerRecord["chat"],
    session: GbxSession,
  ): Promise<ServerRecord["chat"]> {
    try {
      await session.call("ChatEnableManualRouting", chat.manualRouting);
      return chat;
    } catch (error) {
      this.log.warn({ err: error }, "Chat routing is held by another client");
      return { ...chat, manualRouting: false };
    }
  }

  // Attached before callbacks are enabled, so the archive also gets the ones that come during setup
  private archiveCallbacks(session: GbxSession): void {
    const { archive } = this.deps;
    if (!archive) return;
    session.onCallback((method, data) => {
      if (this.recordEvents && session === this.session)
        archive.record(this.serverId, method, data);
    });
  }

  private setRecording(enabled: boolean): void {
    if (enabled === this.recordEvents) return;
    if (!enabled) this.markRecording("Disconnected");
    this.recordEvents = enabled;
    if (enabled) this.markRecording("Connected");
  }

  private markRecording(state: "Connected" | "Disconnected"): void {
    if (this.recordEvents && this.session)
      this.deps.archive?.mark(this.serverId, `TMControlPanel.${state}`, {});
  }

  private onCallback(method: string, data: unknown): void {
    this.watchdog.callback(method, data);
    this.uiModules.handleCallback(method, data);
    // Raw, for plugins that need a callback the runtime doesn't handle
    if (this.events.listenerCount("gbxCallback") > 0) {
      this.events.emit("gbxCallback", toGbxCallback(method, data));
    }
    let event;
    try {
      event = parseCallback(method, data);
    } catch (error) {
      this.log.warn({ err: error, method }, "Malformed GBX callback");
      return;
    }
    if (event) void this.handler.handle(event);
  }

  private async onSessionLost(session: GbxSession): Promise<void> {
    if (session !== this.session) return;
    this.markRecording("Disconnected");
    this.session = null;

    if (!this.connected) return;
    this.connected = false;
    this.connectedAt = null;
    this.log.info("Disconnected from GBX server");

    await this.plugins.unloadAll();
    this.manialinks.clear();
    this.codriverWindows?.reset();
    this.gameWindows.reset();
    this.commandsWindows.reset();
    this.events.emit("disconnect");
    this.supervisor.handleConnectionLost();
  }

  private async closeSession(reason?: string): Promise<void> {
    const session = this.session;
    if (!session) return;

    if (this.connected) {
      if (reason) await this.notice(`Disconnecting: ${reason}`);
      // Unload first so widgets are removed while the session can still send
      await this.plugins.unloadAll();
      this.connected = false;
      this.connectedAt = null;
      this.codriverWindows?.reset();
      this.gameWindows.reset();
      this.commandsWindows.reset();
      this.events.emit("disconnect");
    }

    this.markRecording("Disconnected");
    this.session = null;
    this.manialinks.clear();
    try {
      await session.disconnect();
    } catch (error) {
      this.log.warn(
        { err: errorMessage(error) },
        "Error while closing GBX session",
      );
    }
  }
}
