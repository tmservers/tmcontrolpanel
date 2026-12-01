import type { Logger } from "../logger";
import type { Clock, OnlinePlayer, PlayerSessionRepository } from "../ports";

export const HEARTBEAT_MS = 5 * 60_000;

export interface PlayerSessionTrackerDeps {
  serverId: string;
  repo: PlayerSessionRepository;
  clock: Clock;
  log: Logger;
}

// Records player visits of one server; writes run one at a time so a quick reconnect keeps its order
export class PlayerSessionTracker {
  private queue: Promise<void> = Promise.resolve();
  private heartbeat: unknown = null;
  private stopped = false;

  constructor(private readonly deps: PlayerSessionTrackerDeps) {}

  connect(player: OnlinePlayer): void {
    this.run("open", (repo, id, at) => repo.open(id, player, at));
  }

  disconnect(login: string): void {
    this.run("close", (repo, id, at) => repo.close(id, login, at));
  }

  // Full player list after (re)connecting; also closes sessions a crash left open
  sync(players: OnlinePlayer[]): void {
    this.run("sync", (repo, id, at) => repo.sync(id, players, at));
    this.startHeartbeat();
  }

  // The controller lost the server; nobody can be seen any more
  connectionLost(): void {
    this.stopHeartbeat();
    this.run("closeAll", (repo, id, at) => repo.closeAll(id, at));
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.connectionLost();
    this.stopped = true;
    await this.queue;
  }

  // Waits for queued writes; for tests
  idle(): Promise<void> {
    return this.queue;
  }

  private startHeartbeat(): void {
    if (this.heartbeat || this.stopped) return;
    this.heartbeat = this.deps.clock.setTimeout(() => {
      this.heartbeat = null;
      this.run("touch", (repo, id, at) => repo.touch(id, at));
      this.startHeartbeat();
    }, HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (!this.heartbeat) return;
    this.deps.clock.clearTimeout(this.heartbeat);
    this.heartbeat = null;
  }

  private run(
    op: string,
    write: (
      repo: PlayerSessionRepository,
      serverId: string,
      at: Date,
    ) => Promise<void>,
  ): void {
    if (this.stopped) return;
    const at = new Date(this.deps.clock.now());
    this.queue = this.queue.then(async () => {
      try {
        await write(this.deps.repo, this.deps.serverId, at);
      } catch (error) {
        this.deps.log.error(
          { err: error, op },
          "Failed to record player session",
        );
      }
    });
  }
}
