import type { GbxConnection } from "../gbx/connection";
import type { Logger } from "../logger";
import type { ActiveGroupBan, Clock, GroupBanRepository } from "../ports";

export interface GroupBanGuardDeps {
  serverId: string;
  repo: GroupBanRepository;
  gbx: GbxConnection;
  clock: Clock;
  log: Logger;
}

export function groupBanMessage(ban: ActiveGroupBan): string {
  const reason = ban.reason ? `: ${ban.reason}` : "";
  const until = ban.expiresAt
    ? ` until ${ban.expiresAt.toISOString().slice(0, 16).replace("T", " ")} UTC`
    : "";
  return `You are banned from ${ban.groupName}${reason}${until}`;
}

// Kicks players that are banned in one of the server's groups
export class GroupBanGuard {
  constructor(private readonly deps: GroupBanGuardDeps) {}

  async checkPlayer(login: string): Promise<void> {
    try {
      const ban = await this.deps.repo.findActive(
        this.deps.serverId,
        login,
        new Date(this.deps.clock.now()),
      );
      if (ban) await this.kick(login, ban);
    } catch (error) {
      // A failed lookup lets the player in; the next check catches them
      this.deps.log.error({ err: error, login }, "Group ban check failed");
    }
  }

  async checkPlayers(logins: string[]): Promise<void> {
    if (logins.length === 0) return;
    try {
      const banned = await this.deps.repo.findBannedLogins(
        this.deps.serverId,
        logins,
        new Date(this.deps.clock.now()),
      );
      await Promise.all(
        [...banned].map(([login, ban]) => this.kick(login, ban)),
      );
    } catch (error) {
      this.deps.log.error({ err: error }, "Group ban check failed");
    }
  }

  private async kick(login: string, ban: ActiveGroupBan): Promise<void> {
    try {
      await this.deps.gbx.call("Kick", login, groupBanMessage(ban));
      this.deps.log.info({ login }, "Kicked group-banned player");
    } catch (error) {
      // Usually the player already left
      this.deps.log.debug({ err: error, login }, "Could not kick player");
    }
  }
}
