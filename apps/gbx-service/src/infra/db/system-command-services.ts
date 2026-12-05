import type { DbClient } from "@tmcontrolpanel/db";
import type { Redis } from "ioredis";
import type { StaffRole } from "../../core/chat/staff-commands";
import type { SystemCommandServices } from "../../core/chat/system-commands";

export class PrismaSystemCommandServices implements SystemCommandServices {
  constructor(
    private readonly db: DbClient,
    private readonly redis: Pick<Redis, "status" | "ping">,
  ) {}

  async isAdmin(serverId: string, login: string): Promise<boolean> {
    const user = await this.db.users.findFirst({
      where: {
        login,
        deletedAt: null,
        OR: [
          { admin: true },
          { userServers: { some: { serverId, role: "Admin" } } },
          {
            groupMembers: {
              some: {
                role: "Admin",
                group: {
                  deletedAt: null,
                  groupServers: { some: { serverId } },
                },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    return user !== null;
  }

  async staffRole(serverId: string, login: string): Promise<StaffRole | null> {
    const users = await this.db.users.findMany({
      where: { login, deletedAt: null },
      select: {
        admin: true,
        userServers: { where: { serverId }, select: { role: true } },
        groupMembers: {
          where: {
            group: { deletedAt: null, groupServers: { some: { serverId } } },
          },
          select: { role: true },
        },
      },
    });
    const roles = new Set<string>();
    for (const user of users) {
      if (user.admin) return "Admin";
      for (const { role } of [...user.userServers, ...user.groupMembers])
        roles.add(role);
    }
    if (roles.has("Admin")) return "Admin";
    return roles.has("Moderator") ? "Moderator" : null;
  }

  async checkDatabase(): Promise<void> {
    await this.db.$queryRaw`SELECT 1`;
  }

  async checkRedis(): Promise<void> {
    if (this.redis.status !== "ready") throw new Error("Redis is not ready");
    if ((await this.redis.ping()) !== "PONG")
      throw new Error("Redis ping failed");
  }
}
