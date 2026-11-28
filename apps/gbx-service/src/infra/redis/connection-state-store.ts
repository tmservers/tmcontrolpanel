import type { Redis } from "ioredis";
import type { ConnectionStateStore } from "../../core/ports";

const TTL_SECONDS = 30 * 24 * 60 * 60;

export class RedisConnectionStateStore implements ConnectionStateStore {
  constructor(private readonly redis: Redis) {}

  async swap(serverId: string, state: "up" | "down"): Promise<string | null> {
    const key = `webhooks:connection:${serverId}`;
    const result = await this.redis
      .multi()
      .getset(key, state)
      .expire(key, TTL_SECONDS)
      .exec();
    const [error, previous] = result?.[0] ?? [null, null];
    if (error) throw error;
    return typeof previous === "string" ? previous : null;
  }
}
