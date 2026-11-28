import {
  WEBHOOK_TEST_EVENT,
  type WebhookEventData,
  type WebhookEventType,
  type WebhookPayload,
} from "@tmcontrolpanel/shared";
import { randomUUID } from "node:crypto";
import { errorMessage } from "../errors";
import type { Logger } from "../logger";
import type {
  Clock,
  WebhookAttemptResult,
  WebhookDeliveryJob,
  WebhookRepository,
  WebhookSender,
  WebhookTarget,
} from "../ports";
import { toDiscordMessage } from "./discord";
import {
  DELIVERY_HEADER,
  EVENT_HEADER,
  SIGNATURE_HEADER,
  signWebhook,
  TIMESTAMP_HEADER,
} from "./signing";

// Delay before attempt 2, 3, ...; the attempt after the last one gives up
export const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const REQUEST_TIMEOUT_MS = 10_000;
// Long enough for one request; a worker that dies mid-send frees the row after this
const LEASE_MS = 60_000;
const TARGET_CACHE_MS = 30_000;
const SWEEP_INTERVAL_MS = 15_000;
const SWEEP_BATCH = 50;
const PRUNE_INTERVAL_MS = 60 * 60_000;
const LOG_RETENTION_MS = 7 * 24 * 60 * 60_000;

// The entry point features use to publish an event for a server, e.g. scheduled tasks (#348)
export interface PanelEventEmitter {
  emit<T extends WebhookEventType>(
    serverId: string,
    serverName: string | null,
    type: T,
    data: WebhookEventData[T],
  ): void;
}

export const noopEventEmitter: PanelEventEmitter = { emit() {} };

export interface WebhookDispatcherDeps {
  repo: WebhookRepository;
  sender: WebhookSender;
  clock: Clock;
  log: Logger;
  // Servers whose lease this process holds; only they emit and retry deliveries
  ownedServerIds(): string[];
  newId?: () => string;
}

export interface TestResult {
  ok: boolean;
  status: number | null;
  error: string | null;
  durationMs: number;
}

// Fans events out to the subscribed webhooks and retries failed deliveries from the outbox
export class WebhookDispatcher implements PanelEventEmitter {
  private readonly targets = new Map<
    string,
    { at: number; list: Promise<WebhookTarget[]> }
  >();
  private sweepTimer: unknown = null;
  private lastPrune = 0;
  private sweeping = false;
  private stopped = true;
  private readonly inFlight = new Set<Promise<void>>();

  constructor(private readonly deps: WebhookDispatcherDeps) {}

  emit<T extends WebhookEventType>(
    serverId: string,
    serverName: string | null,
    type: T,
    data: WebhookEventData[T],
  ): void {
    if (!this.deps.ownedServerIds().includes(serverId)) return;
    const payload: WebhookPayload = {
      id: (this.deps.newId ?? randomUUID)(),
      type,
      occurredAt: new Date(this.deps.clock.now()).toISOString(),
      server: { id: serverId, name: serverName },
      data,
    };
    this.track(this.publish(serverId, payload));
  }

  // Config changed in the panel; the next event reads it again
  invalidate(serverId?: string): void {
    if (serverId) this.targets.delete(serverId);
    else this.targets.clear();
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.scheduleSweep();
  }

  // Waits for requests in flight; unsent rows stay in the outbox for the next owner
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.sweepTimer) this.deps.clock.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    await Promise.allSettled([...this.inFlight]);
  }

  // One-off test request; not stored and not retried
  async test(
    webhookId: string,
    server?: { id: string; name: string | null },
  ): Promise<TestResult> {
    const target = await this.deps.repo.findById(webhookId);
    if (!target) {
      return {
        ok: false,
        status: null,
        error: "Webhook not found",
        durationMs: 0,
      };
    }
    const payload: WebhookPayload = {
      id: (this.deps.newId ?? randomUUID)(),
      type: WEBHOOK_TEST_EVENT,
      occurredAt: new Date(this.deps.clock.now()).toISOString(),
      server: server ?? { id: "", name: null },
      data: {},
    };
    const outcome = await this.request(target, payload, `test-${payload.id}`);
    return {
      ok: outcome.ok,
      status: outcome.status,
      error: outcome.error,
      durationMs: outcome.durationMs,
    };
  }

  // Exposed for tests; normally driven by the timer
  async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const owned = this.deps.ownedServerIds();
      if (owned.length > 0) {
        const now = this.deps.clock.now();
        const jobs = await this.deps.repo.claimDue(
          owned,
          new Date(now),
          new Date(now + LEASE_MS),
          SWEEP_BATCH,
        );
        await Promise.all(jobs.map((job) => this.deliver(job)));
      }
      await this.pruneIfDue();
    } catch (error) {
      this.deps.log.error({ err: error }, "Webhook sweep failed");
    } finally {
      this.sweeping = false;
    }
  }

  private scheduleSweep(): void {
    if (this.stopped) return;
    this.sweepTimer = this.deps.clock.setTimeout(() => {
      void this.sweep().finally(() => this.scheduleSweep());
    }, SWEEP_INTERVAL_MS);
  }

  private async pruneIfDue(): Promise<void> {
    const now = this.deps.clock.now();
    if (now - this.lastPrune < PRUNE_INTERVAL_MS) return;
    this.lastPrune = now;
    await this.deps.repo.prune(new Date(now - LOG_RETENTION_MS));
  }

  private track(work: Promise<void>): void {
    this.inFlight.add(work);
    void work.finally(() => this.inFlight.delete(work));
  }

  private async publish(serverId: string, payload: WebhookPayload) {
    try {
      const targets = (await this.findTargets(serverId)).filter((target) =>
        target.events.includes(payload.type),
      );
      if (targets.length === 0) return;
      const jobs = await this.deps.repo.createDeliveries(
        serverId,
        payload,
        targets.map((target) => target.id),
        new Date(this.deps.clock.now() + LEASE_MS),
      );
      const byId = new Map(targets.map((target) => [target.id, target]));
      await Promise.all(
        jobs.map((job) => this.deliver(job, byId.get(job.webhookId))),
      );
    } catch (error) {
      this.deps.log.error(
        { err: error, serverId, event: payload.type },
        "Failed to queue webhook deliveries",
      );
    }
  }

  private findTargets(serverId: string): Promise<WebhookTarget[]> {
    const now = this.deps.clock.now();
    const cached = this.targets.get(serverId);
    if (cached && now - cached.at < TARGET_CACHE_MS) return cached.list;
    const list = this.deps.repo.findTargets(serverId);
    this.targets.set(serverId, { at: now, list });
    // A failed lookup must not stick for the whole cache period
    list.catch(() => this.targets.delete(serverId));
    return list;
  }

  private async deliver(
    job: WebhookDeliveryJob,
    known?: WebhookTarget,
  ): Promise<void> {
    const attempts = job.attempts + 1;
    try {
      // Retries re-read the webhook, so an edited URL or a disabled hook is respected
      const target = known ?? (await this.deps.repo.findById(job.webhookId));
      if (
        !target ||
        !target.enabled ||
        !target.events.includes(job.payload.type)
      ) {
        await this.deps.repo.saveAttempt(job.id, {
          status: "failed",
          attempts: job.attempts,
          nextAttemptAt: null,
          responseStatus: null,
          error: "Webhook was removed, disabled or unsubscribed",
          durationMs: 0,
        });
        return;
      }
      const outcome = await this.request(target, job.payload, job.id);
      await this.deps.repo.saveAttempt(job.id, this.result(outcome, attempts));
    } catch (error) {
      this.deps.log.error(
        { err: error, deliveryId: job.id },
        "Webhook delivery failed unexpectedly",
      );
    }
  }

  private result(outcome: Outcome, attempts: number): WebhookAttemptResult {
    const base = {
      attempts,
      responseStatus: outcome.status,
      error: outcome.error,
      durationMs: outcome.durationMs,
    };
    if (outcome.ok) return { ...base, status: "success", nextAttemptAt: null };
    if (!outcome.retry || attempts >= MAX_ATTEMPTS) {
      return { ...base, status: "failed", nextAttemptAt: null };
    }
    const delay = Math.max(
      RETRY_DELAYS_MS[attempts - 1],
      outcome.retryAfterMs ?? 0,
    );
    return {
      ...base,
      status: "pending",
      nextAttemptAt: new Date(this.deps.clock.now() + delay),
    };
  }

  private async request(
    target: WebhookTarget,
    payload: WebhookPayload,
    deliveryId: string,
  ): Promise<Outcome> {
    const body = JSON.stringify(
      target.type === "discord" ? toDiscordMessage(payload) : payload,
    );
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "user-agent": "TMControlPanel-Webhooks",
    };
    if (target.type === "generic") {
      const timestamp = Math.floor(this.deps.clock.now() / 1000);
      headers[EVENT_HEADER] = payload.type;
      headers[DELIVERY_HEADER] = deliveryId;
      headers[TIMESTAMP_HEADER] = String(timestamp);
      if (target.secret)
        headers[SIGNATURE_HEADER] = signWebhook(target.secret, timestamp, body);
    }

    // Monotonic, so a wall-clock jump can't produce a negative duration
    const started = performance.now();
    try {
      const response = await this.deps.sender.send({
        url: target.url,
        headers,
        body,
        timeoutMs: REQUEST_TIMEOUT_MS,
      });
      return classify(response, elapsedSince(started));
    } catch (error) {
      const message = errorMessage(error);
      return {
        ok: false,
        status: null,
        // A blocked address won't unblock itself; retrying only adds noise
        retry: !isBlocked(error),
        error: message.slice(0, 1000),
        durationMs: elapsedSince(started),
      };
    }
  }
}

const elapsedSince = (started: number) =>
  Math.round(performance.now() - started);

function isBlocked(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "EPRIVATE" || code === "EBLOCKED";
}

interface Outcome {
  ok: boolean;
  status: number | null;
  retry: boolean;
  retryAfterMs?: number;
  error: string | null;
  durationMs: number;
}

// 2xx is done; 408, 429 and 5xx are retried; other 4xx mean the request itself is wrong
function classify(
  response: { status: number; body: string },
  durationMs: number,
): Outcome {
  const { status } = response;
  if (status >= 200 && status < 300) {
    return { ok: true, status, retry: false, error: null, durationMs };
  }
  const retry = status === 408 || status === 429 || status >= 500;
  let retryAfterMs: number | undefined;
  if (status === 429) {
    // Discord sends retry_after (seconds) in the body
    try {
      const parsed = JSON.parse(response.body) as { retry_after?: number };
      if (typeof parsed.retry_after === "number")
        retryAfterMs = Math.ceil(parsed.retry_after * 1000);
    } catch {
      // Not JSON; the normal backoff applies
    }
  }
  const snippet = response.body.trim().slice(0, 300);
  return {
    ok: false,
    status,
    retry,
    retryAfterMs,
    error: `HTTP ${status}${snippet ? `: ${snippet}` : ""}`,
    durationMs,
  };
}
