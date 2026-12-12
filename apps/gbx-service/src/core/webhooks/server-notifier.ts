import type {
  ScheduledTaskRunEvent,
  Scores,
  SMapInfo,
  WebhookEventData,
  WebhookEventType,
} from "@tmcontrolpanel/shared";
import type { TypedEventBus } from "../events";
import type { LiveState } from "../live/live-state";
import type { Logger } from "../logger";
import type { ConnectionStateStore } from "../ports";
import type { ServerRecordEvent } from "../server/match-recorder";
import type { ServerEventMap } from "../server/server-events";
import type { PanelEventEmitter } from "./webhook-dispatcher";

export interface ServerNotifierDeps {
  serverId: string;
  serverName(): string | null;
  bus: TypedEventBus<ServerEventMap>;
  state: LiveState;
  events: PanelEventEmitter;
  connections?: ConnectionStateStore;
  // True while the runtime is handed to another worker or shut down; that is not an outage
  disposing(): boolean;
  log: Logger;
}

const STANDINGS_LIMIT = 50;

type LoadedMap = { uid: string; name: string };

// Turns one server's runtime events into panel events (webhooks)
export class ServerNotifier {
  // Last map this worker saw load; null until the first BeginMap after it took the server
  private currentMap: LoadedMap | null = null;

  constructor(private readonly deps: ServerNotifierDeps) {
    const { bus } = deps;
    bus.on("connect", () => this.onConnection("up"));
    bus.on("disconnect", () => {
      if (!deps.disposing()) return this.onConnection("down");
    });
    bus.on("beginMatch", () => this.matchStarted());
    bus.on("scores", (scores) => {
      if (scores.section === "EndMatch") this.matchFinished(scores);
    });
  }

  serverRecord(record: ServerRecordEvent): void {
    this.emit("record.new", {
      mapUid: record.map.uid,
      mapName: record.map.name,
      login: record.login,
      name: this.playerName(record.login),
      time: record.time,
      previousTime: record.previous?.time ?? null,
      previousLogin: record.previous?.login ?? null,
    });
  }

  // BeginMap also fires when a map restarts; only a different map is a change
  mapLoaded(map: SMapInfo): void {
    if (!map?.UId) return;
    const previous = this.currentMap;
    this.currentMap = { uid: map.UId, name: map.Name ?? "" };
    if (previous?.uid === map.UId) return;
    this.emit("map.changed", {
      mapUid: map.UId,
      mapName: map.Name || null,
      previousMapUid: previous?.uid ?? null,
      previousMapName: previous?.name || null,
    });
  }

  // Watches successful GBX calls, from the panel, plugins and chat commands alike
  gbxCall(method: string, params: unknown[]): void {
    const login = typeof params[0] === "string" ? params[0] : null;
    if (!login) return;
    const reason =
      typeof params[1] === "string" && params[1] ? params[1] : undefined;
    switch (method) {
      case "Kick":
        return this.emit("player.kicked", { login, reason });
      case "Ban":
        return this.emit("player.banned", {
          login,
          reason,
          blacklisted: false,
        });
      case "BanAndBlackList":
        return this.emit("player.banned", { login, reason, blacklisted: true });
      case "BlackList":
        return this.emit("player.banned", { login, blacklisted: true });
    }
  }

  // Failures only; skipped (missed) runs after an outage would only be noise
  taskRan(run: ScheduledTaskRunEvent): void {
    if (run.status !== "failed") return;
    this.emit("scheduled_task.failed", {
      taskId: run.taskId,
      name: run.name,
      type: run.type,
      error: run.error?.slice(0, 1000) ?? null,
      scheduledFor: run.scheduledFor,
      durationMs: run.durationMs,
    });
  }

  pluginCrashed(plugin: string, error: string): void {
    this.emit("plugin.crashed", { plugin, error: error.slice(0, 1000) });
  }

  pluginDisabled(plugin: string, reason: string): void {
    this.emit("plugin.disabled", { plugin, reason: reason.slice(0, 1000) });
  }

  // Only a change is announced, so a handover between workers stays silent
  private async onConnection(state: "up" | "down"): Promise<void> {
    let previous: string | null = null;
    try {
      previous =
        (await this.deps.connections?.swap(this.deps.serverId, state)) ?? null;
    } catch (error) {
      this.deps.log.warn({ err: error }, "Could not read the connection state");
    }
    if (previous === state) return;
    if (state === "up") this.emit("server.connected", {});
    else this.emit("server.disconnected", {});
  }

  private matchStarted(): void {
    const { liveInfo, activeMapRecord } = this.deps.state;
    this.emit("match.started", {
      mode: liveInfo.type,
      mapUid: liveInfo.currentMap || activeMapRecord?.uid || null,
      mapName: activeMapRecord?.name ?? null,
    });
  }

  private matchFinished(scores: Scores): void {
    const { liveInfo, activeMapRecord } = this.deps.state;
    const standings = [...scores.players]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, STANDINGS_LIMIT)
      .map((player) => ({
        rank: player.rank,
        login: player.login,
        name: player.name,
        points: player.matchpoints,
        bestTime: player.bestracetime > 0 ? player.bestracetime : -1,
      }));
    this.emit("match.finished", {
      mode: liveInfo.type,
      mapUid: liveInfo.currentMap || activeMapRecord?.uid || null,
      mapName: activeMapRecord?.name ?? null,
      useTeams: scores.useteams,
      winnerTeam: scores.winnerteam,
      winnerPlayer: scores.winnerplayer,
      standings,
      teams: scores.useteams
        ? scores.teams.map((team) => ({
            id: team.id,
            name: team.name,
            points: team.matchpoints,
          }))
        : [],
    });
  }

  private playerName(login: string): string {
    return this.deps.state.getPlayerRound(login)?.name ?? login;
  }

  private emit<T extends WebhookEventType>(
    type: T,
    data: WebhookEventData[T],
  ): void {
    this.deps.events.emit(
      this.deps.serverId,
      this.deps.serverName(),
      type,
      data,
    );
  }
}
