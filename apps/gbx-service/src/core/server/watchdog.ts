import {
  watchdogBackoffMs,
  type WatchdogReason,
  type WatchdogRecoveryRequest,
  type WatchdogRecoveryResponse,
  type WatchdogSettings,
  type WebhookEventData,
  type WebhookEventType,
} from "@tmcontrolpanel/shared";
import type { Logger } from "../logger";
import { metrics } from "../metrics";
import type { Clock, WatchdogEventRepository } from "../ports";

const recoveries = metrics.counter(
  "tmcp_gbx_watchdog_recoveries_total",
  "Recovery actions started by the health watchdog",
);

// Asks the panel to restart or power-cycle a server; the panel holds the cloud secrets
export interface WatchdogRecoveryClient {
  recover(request: WatchdogRecoveryRequest): Promise<WatchdogRecoveryResponse>;
}

export const WATCHDOG_HISTORY_RETENTION_MS = 30 * 24 * 60 * 60_000;

// Stores events per server and drops old ones on each write; incidents are rare, so this stays cheap
export function watchdogHistory(
  repo: WatchdogEventRepository,
  serverId: string,
  clock: Clock,
): WatchdogHistory {
  return {
    async record(type, data) {
      await repo.append(serverId, type, data);
      await repo.prune(
        serverId,
        new Date(clock.now() - WATCHDOG_HISTORY_RETENTION_MS),
      );
    },
  };
}

export interface WatchdogHistory {
  record(type: WebhookEventType, data: Record<string, unknown>): Promise<void>;
}

// What the watchdog needs from the runtime
export interface WatchdogProbe {
  connected(): boolean;
  // An admin disconnected the server or stopped reconnecting; that is not an outage
  manuallyOffline(): boolean;
  ping(timeoutMs: number): Promise<void>;
  // TriggerModeScriptEventArray; the answer arrives as a callback
  callScript(method: string, ...params: unknown[]): Promise<unknown>;
  playerCount(): number;
  reconnect(): Promise<unknown>;
}

export interface WatchdogDeps {
  serverId: string;
  clock: Clock;
  log: Logger;
  probe: WatchdogProbe;
  recovery?: WatchdogRecoveryClient;
  emit<T extends WebhookEventType>(type: T, data: WebhookEventData[T]): void;
  // Persists events for the public API history; a failed write never blocks the watchdog
  history?: WatchdogHistory;
  tickMs?: number;
}

interface Incident {
  reason: WatchdogReason;
  startedAt: number;
  attempts: number;
  nextAttemptAt: number;
  gaveUp: boolean;
  // An admin silenced the incident: no more recovery attempts or gave_up alerts
  acknowledged: boolean;
}

// Callbacks that show players doing something, or the match moving on
const ACTIVITY_CALLBACKS = new Set([
  "ManiaPlanet.PlayerConnect",
  "ManiaPlanet.PlayerDisconnect",
  "ManiaPlanet.PlayerChat",
  "ManiaPlanet.PlayerManialinkPageAnswer",
  "ManiaPlanet.BeginMap",
  "ManiaPlanet.EndMap",
  "ManiaPlanet.BeginMatch",
]);
const ACTIVITY_SCRIPT_CALLBACKS = new Set([
  "Trackmania.Event.WayPoint",
  "Trackmania.Event.StartLine",
  "Trackmania.Event.GiveUp",
  "Trackmania.Event.Respawn",
  "Maniaplanet.StartRound_Start",
  "Maniaplanet.StartMap_Start",
  "Maniaplanet.EndMap_Start",
]);

const RECONNECT_INTERVAL_MS = 30_000;
const SCRIPT_PROBE_CALLBACK = "Maniaplanet.Pause.Status";
const SCRIPT_PROBE_PREFIX = "tmcp-watchdog-";

// Detects a dead or stuck dedicated server and runs the configured recovery with backoff
export class Watchdog {
  private settings: WatchdogSettings | null = null;
  private timer: unknown = null;
  private running = false;
  private stopped = true;
  private incident: Incident | null = null;
  private pingFailures = 0;
  private lastCallbackAt: number;
  private lastActivityAt: number;
  private disconnectedSince: number | null = null;
  private lastReconnectAt = 0;
  // Unanswered mode script probes in a row while players looked idle
  private scriptMisses = 0;
  private scriptProbe: { id: string; resolve: (ok: boolean) => void } | null =
    null;
  private probeSequence = 0;
  private readonly tickMs: number;

  constructor(private readonly deps: WatchdogDeps) {
    this.tickMs = deps.tickMs ?? 15_000;
    this.lastCallbackAt = deps.clock.now();
    this.lastActivityAt = this.lastCallbackAt;
  }

  get state(): { incident: Readonly<Incident> | null; pingFailures: number } {
    return { incident: this.incident, pingFailures: this.pingFailures };
  }

  configure(settings: WatchdogSettings | null): void {
    const enabled = settings?.enabled ? settings : null;
    if (!enabled && this.settings) this.reset();
    this.settings = enabled;
    this.syncTimer();
  }

  start(): void {
    this.stopped = false;
    this.syncTimer();
  }

  stop(): void {
    this.stopped = true;
    this.syncTimer();
  }

  // Every raw callback of the current session
  callback(method: string, data: unknown): void {
    const now = this.deps.clock.now();
    this.lastCallbackAt = now;
    const name =
      method === "ManiaPlanet.ModeScriptCallbackArray" && Array.isArray(data)
        ? data[0]
        : null;
    if (name === SCRIPT_PROBE_CALLBACK) this.answerScriptProbe(data);
    if (
      ACTIVITY_CALLBACKS.has(method) ||
      (typeof name === "string" && ACTIVITY_SCRIPT_CALLBACKS.has(name))
    )
      this.lastActivityAt = now;
  }

  connected(): void {
    const now = this.deps.clock.now();
    this.lastCallbackAt = now;
    this.lastActivityAt = now;
    this.pingFailures = 0;
    this.scriptMisses = 0;
    this.disconnectedSince = null;
  }

  // One check; public so tests can drive it without timers
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.check();
    } catch (error) {
      this.deps.log.error({ err: error }, "Health watchdog check failed");
    } finally {
      this.running = false;
    }
  }

  // A timer only runs while the watchdog is both started and enabled
  private syncTimer(): void {
    const wanted = !this.stopped && this.settings !== null;
    if (wanted && this.timer === null) this.schedule();
    if (!wanted && this.timer !== null) {
      this.deps.clock.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    this.timer = this.deps.clock.setTimeout(async () => {
      await this.tick();
      this.timer = null;
      this.syncTimer();
    }, this.tickMs);
  }

  private reset(): void {
    this.incident = null;
    this.pingFailures = 0;
    this.scriptMisses = 0;
    this.disconnectedSince = null;
  }

  private async check(): Promise<void> {
    const settings = this.settings;
    const { probe } = this.deps;
    if (!settings || probe.manuallyOffline()) {
      this.reset();
      return;
    }

    const now = this.deps.clock.now();
    const problem = await this.detect(settings, now);
    if (!problem) {
      if (this.incident && probe.connected()) this.recovered(now);
      return;
    }

    if (!this.incident) {
      this.incident = {
        reason: problem.reason,
        startedAt: now,
        attempts: 0,
        nextAttemptAt: now,
        gaveUp: false,
        acknowledged: false,
      };
      this.deps.log.warn(problem, "Health watchdog found the server unhealthy");
      this.publish("watchdog.unhealthy", problem);
    }
    const incident = this.incident;

    // The supervisor may have given up while the machine was rebooting
    if (
      incident.attempts > 0 &&
      !probe.connected() &&
      now - this.lastReconnectAt >= RECONNECT_INTERVAL_MS
    ) {
      this.lastReconnectAt = now;
      void probe.reconnect();
    }

    if (
      settings.action === "notify" ||
      incident.gaveUp ||
      incident.acknowledged
    )
      return;
    if (now < incident.nextAttemptAt) return;
    if (incident.attempts >= settings.maxAttempts) {
      incident.gaveUp = true;
      this.deps.log.warn(
        { attempts: incident.attempts },
        "Health watchdog gave up recovering the server",
      );
      this.publish("watchdog.gave_up", {
        reason: incident.reason,
        attempts: incident.attempts,
      });
      return;
    }

    incident.attempts += 1;
    incident.nextAttemptAt =
      now + watchdogBackoffMs(settings.backoffSec, incident.attempts);
    await this.recover(settings, incident);
  }

  private async detect(
    settings: WatchdogSettings,
    now: number,
  ): Promise<{ reason: WatchdogReason; detail: string } | null> {
    const { probe } = this.deps;
    if (!probe.connected()) {
      this.pingFailures = 0;
      this.disconnectedSince ??= now;
      const offline = now - this.disconnectedSince;
      if (settings.offlineSec > 0 && offline >= settings.offlineSec * 1000)
        return {
          reason: "offline",
          detail: `Unreachable for ${Math.round(offline / 1000)}s`,
        };
      // While an incident is open, a down server stays unhealthy
      return this.incident
        ? { reason: this.incident.reason, detail: "Still unreachable" }
        : null;
    }
    this.disconnectedSince = null;

    try {
      await probe.ping(settings.pingTimeoutSec * 1000);
      this.pingFailures = 0;
    } catch (error) {
      this.pingFailures += 1;
      this.deps.log.warn(
        { err: error, failures: this.pingFailures },
        "Health watchdog ping failed",
      );
      if (this.pingFailures >= settings.pingFailures || this.incident)
        return {
          reason: "ping",
          detail: `${this.pingFailures} pings in a row failed`,
        };
      return null;
    }

    const silent = now - this.lastCallbackAt;
    if (
      settings.callbackSilenceSec > 0 &&
      silent >= settings.callbackSilenceSec * 1000
    )
      return {
        reason: "callbackSilence",
        detail: `No callbacks for ${Math.round(silent / 1000)}s`,
      };

    const players = probe.playerCount();
    if (players === 0) {
      this.lastActivityAt = now;
      this.scriptMisses = 0;
    }
    const stalled = now - this.lastActivityAt;
    if (
      settings.playerStallSec === 0 ||
      players === 0 ||
      stalled < settings.playerStallSec * 1000
    )
      return null;

    // Idle players are normal (AFK, no time limit); only a mode script that stops answering is a stall
    if (await this.scriptAnswers(settings.pingTimeoutSec * 1000)) {
      this.scriptMisses = 0;
      this.lastActivityAt = this.deps.clock.now();
      return null;
    }
    this.scriptMisses += 1;
    if (this.scriptMisses < settings.pingFailures && !this.incident)
      return null;
    return {
      reason: "playerStall",
      detail: `${players} players online, no activity for ${Math.round(stalled / 1000)}s and the game mode stopped answering`,
    };
  }

  // Asks the mode script for its pause status and waits for the matching callback
  private async scriptAnswers(timeoutMs: number): Promise<boolean> {
    this.scriptProbe?.resolve(false);
    const id = `${SCRIPT_PROBE_PREFIX}${++this.probeSequence}`;
    let timer: unknown = null;
    const answered = new Promise<boolean>((resolve) => {
      this.scriptProbe = { id, resolve };
      timer = this.deps.clock.setTimeout(() => resolve(false), timeoutMs);
    });
    try {
      await this.deps.probe.callScript("Maniaplanet.Pause.GetStatus", id);
      return await answered;
    } catch (error) {
      this.deps.log.warn({ err: error }, "Health watchdog script probe failed");
      return false;
    } finally {
      this.deps.clock.clearTimeout(timer);
      if (this.scriptProbe?.id === id) this.scriptProbe = null;
    }
  }

  private answerScriptProbe(data: unknown): void {
    const probe = this.scriptProbe;
    if (!probe || !Array.isArray(data)) return;
    let payload: unknown;
    try {
      const text = Array.isArray(data[1]) ? data[1][0] : data[1];
      payload = typeof text === "string" ? JSON.parse(text) : text;
    } catch {
      return;
    }
    if ((payload as { responseid?: unknown } | null)?.responseid === probe.id)
      probe.resolve(true);
  }

  private async recover(
    settings: WatchdogSettings,
    incident: Incident,
  ): Promise<void> {
    const action = settings.action;
    if (action === "notify") return;
    recoveries.inc();
    let result: WatchdogRecoveryResponse;
    if (!this.deps.recovery) {
      result = {
        ok: false,
        error: "Recovery needs PANEL_INTERNAL_URL and PANEL_INTERNAL_TOKEN",
      };
    } else {
      try {
        result = await this.deps.recovery.recover({
          serverId: this.deps.serverId,
          action,
          reason: incident.reason,
          attempt: incident.attempts,
        });
      } catch (error) {
        result = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
    this.deps.log.warn(
      { action, attempt: incident.attempts, ...result },
      "Health watchdog ran a recovery action",
    );
    this.publish("watchdog.recovering", {
      action,
      reason: incident.reason,
      attempt: incident.attempts,
      maxAttempts: settings.maxAttempts,
      ok: result.ok,
      ...(result.error ? { error: result.error.slice(0, 500) } : {}),
    });
  }

  // Silences the ongoing incident; a new incident after recovery alerts again
  acknowledge(): "acknowledged" | "already" | "none" {
    const incident = this.incident;
    if (!incident) return "none";
    if (incident.acknowledged) return "already";
    incident.acknowledged = true;
    this.deps.log.info("Health watchdog incident acknowledged");
    this.publish("watchdog.acknowledged", {
      reason: incident.reason,
      attempts: incident.attempts,
    });
    return "acknowledged";
  }

  private publish<T extends WebhookEventType>(
    type: T,
    data: WebhookEventData[T],
  ): void {
    this.deps.emit(type, data);
    void this.deps.history
      ?.record(type, data as Record<string, unknown>)
      .catch((error) =>
        this.deps.log.warn({ err: error }, "Could not record watchdog event"),
      );
  }

  private recovered(now: number): void {
    const incident = this.incident!;
    this.incident = null;
    this.deps.log.info(
      { attempts: incident.attempts },
      "Health watchdog: the server is healthy again",
    );
    this.publish("watchdog.recovered", {
      attempts: incident.attempts,
      downtimeMs: now - incident.startedAt,
    });
  }
}
