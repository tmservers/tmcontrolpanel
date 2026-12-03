import type {
  OnlinePlayer,
  PlayerSessionRepository,
} from "../../src/core/ports";

const STALE_SESSION_MS = 11 * 60_000;

export interface FakePlayerSession {
  id: number;
  serverId: string;
  login: string;
  nickName: string;
  connectedAt: Date;
  lastSeenAt: Date;
  endedAt: Date | null;
}

export class FakePlayerSessionRepository implements PlayerSessionRepository {
  readonly rows: FakePlayerSession[] = [];

  async open(serverId: string, player: OnlinePlayer, at: Date): Promise<void> {
    await this.close(serverId, player.login, at);
    this.rows.push({
      id: this.rows.length + 1,
      serverId,
      login: player.login,
      nickName: player.nickName.slice(0, 191),
      connectedAt: new Date(at),
      lastSeenAt: new Date(at),
      endedAt: null,
    });
  }

  async close(serverId: string, login: string, at: Date): Promise<void> {
    for (const row of this.openRows(serverId, at)) {
      if (row.login !== login) continue;
      row.lastSeenAt = new Date(at);
      row.endedAt = new Date(at);
    }
  }

  // Mirrors the Prisma adapter: stale sessions end at their lastSeenAt, the newest fresh one is kept
  async sync(
    serverId: string,
    online: OnlinePlayer[],
    at: Date,
  ): Promise<void> {
    const logins = new Set(online.map((player) => player.login));
    const kept = new Set<string>();
    const active = this.rows
      .filter((row) => row.serverId === serverId && !row.endedAt)
      .sort((a, b) => b.connectedAt.getTime() - a.connectedAt.getTime());
    for (const row of active) {
      const fresh = row.lastSeenAt.getTime() >= at.getTime() - STALE_SESSION_MS;
      if (fresh && logins.has(row.login) && !kept.has(row.login)) {
        kept.add(row.login);
        row.lastSeenAt = new Date(at);
      } else {
        row.endedAt = new Date(row.lastSeenAt);
      }
    }
    for (const player of online) {
      if (kept.has(player.login)) continue;
      kept.add(player.login);
      this.rows.push({
        id: this.rows.length + 1,
        serverId,
        login: player.login,
        nickName: player.nickName.slice(0, 191),
        connectedAt: new Date(at),
        lastSeenAt: new Date(at),
        endedAt: null,
      });
    }
  }

  async touch(serverId: string, at: Date): Promise<void> {
    for (const row of this.openRows(serverId, at))
      row.lastSeenAt = new Date(at);
  }

  async closeAll(serverId: string, at: Date): Promise<void> {
    for (const row of this.openRows(serverId, at)) {
      row.lastSeenAt = new Date(at);
      row.endedAt = new Date(at);
    }
  }

  // Open sessions not touched after `at`, like the adapter's lastSeenAt <= at guard
  private openRows(serverId: string, at: Date): FakePlayerSession[] {
    return this.rows.filter(
      (row) =>
        row.serverId === serverId &&
        !row.endedAt &&
        row.lastSeenAt.getTime() <= at.getTime(),
    );
  }
}
