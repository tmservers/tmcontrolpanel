import type { Logger } from "../logger";
import type {
  ChatLogEntry,
  ChatLogRepository,
  ChatLogSettings,
  Clock,
} from "../ports";

const FLUSH_MS = 2_000;
const MAX_BATCH = 100;
// Drops the oldest messages when the database stays unreachable
const MAX_BUFFER = 2_000;
const MAX_MESSAGE_LENGTH = 1_000;
const PRUNE_INTERVAL_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface ChatLogRecorderDeps {
  serverId: string;
  repo: ChatLogRepository;
  clock: Clock;
  log: Logger;
}

// Buffers player chat of one server and writes it in batches; prunes by the server's retention
export class ChatLogRecorder {
  private settings: ChatLogSettings = { enabled: false, retentionDays: 30 };
  private buffer: ChatLogEntry[] = [];
  private flushTimer: unknown = null;
  private pruneTimer: unknown = null;
  private flushing: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly deps: ChatLogRecorderDeps) {}

  configure(settings: ChatLogSettings): void {
    if (this.stopped) return;
    this.settings = settings;
    if (!this.pruneTimer) void this.prune();
  }

  record(
    login: string,
    nickName: string,
    text: string,
    recipient?: string,
  ): void {
    // Commands can carry passwords or other arguments that aren't chat
    if (!this.settings.enabled || this.stopped || text.startsWith("/")) return;
    const message = text.trim();
    if (!message) return;
    this.buffer.push({
      login,
      nickName,
      message: message.slice(0, MAX_MESSAGE_LENGTH),
      ...(recipient && { recipient }),
      createdAt: new Date(this.deps.clock.now()),
    });
    if (this.buffer.length > MAX_BUFFER) {
      this.buffer.splice(0, this.buffer.length - MAX_BUFFER);
    }
    if (this.buffer.length >= MAX_BATCH) void this.flush();
    else this.scheduleFlush();
  }

  async flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.clearFlushTimer();
    this.flushing = this.write().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.pruneTimer) this.deps.clock.clearTimeout(this.pruneTimer);
    this.pruneTimer = null;
    await this.flush();
  }

  private async write(): Promise<void> {
    while (this.buffer.length > 0) {
      const batch = this.buffer.slice(0, MAX_BATCH);
      try {
        await this.deps.repo.append(this.deps.serverId, batch);
        this.buffer.splice(0, batch.length);
      } catch (error) {
        this.deps.log.error({ err: error }, "Failed to store chat messages");
        // Kept for the next attempt
        if (!this.stopped) this.scheduleFlush();
        return;
      }
    }
  }

  private scheduleFlush(): void {
    if (this.flushTimer || this.stopped) return;
    this.flushTimer = this.deps.clock.setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, FLUSH_MS);
  }

  private clearFlushTimer(): void {
    if (!this.flushTimer) return;
    this.deps.clock.clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }

  // Runs also when logging is off, so messages from before it was turned off still expire
  private async prune(): Promise<void> {
    if (this.stopped) return;
    this.pruneTimer = this.deps.clock.setTimeout(
      () => void this.prune(),
      PRUNE_INTERVAL_MS,
    );
    const days = Math.max(1, this.settings.retentionDays);
    try {
      const removed = await this.deps.repo.prune(
        this.deps.serverId,
        new Date(this.deps.clock.now() - days * DAY_MS),
      );
      if (removed > 0) {
        this.deps.log.debug({ removed }, "Pruned chat messages");
      }
    } catch (error) {
      this.deps.log.error({ err: error }, "Failed to prune chat messages");
    }
  }
}
