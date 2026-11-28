import type { DbClient, Prisma } from "@tmcontrolpanel/db";
import {
  parseWebhookEvents,
  type WebhookPayload,
  type WebhookType,
} from "@tmcontrolpanel/shared";
import { decryptServerCredential } from "@tmcontrolpanel/shared/server-credentials";
import { randomUUID } from "node:crypto";
import type {
  WebhookAttemptResult,
  WebhookDeliveryJob,
  WebhookRepository,
  WebhookTarget,
} from "../../core/ports";

const targetSelect = {
  id: true,
  type: true,
  url: true,
  secret: true,
  events: true,
  enabled: true,
} as const;

type TargetRow = Prisma.WebhooksGetPayload<{ select: typeof targetSelect }>;

export class PrismaWebhookRepository implements WebhookRepository {
  constructor(
    private readonly db: DbClient,
    private readonly secretsKey = process.env.SECRETS_KEY ?? "",
  ) {}

  async findTargets(serverId: string): Promise<WebhookTarget[]> {
    const rows = await this.db.webhooks.findMany({
      where: {
        enabled: true,
        deletedAt: null,
        OR: [
          { serverId, server: { deletedAt: null } },
          {
            group: {
              deletedAt: null,
              groupServers: { some: { serverId } },
            },
          },
        ],
      },
      select: targetSelect,
    });
    return rows.flatMap((row) => this.toTarget(row) ?? []);
  }

  async findById(webhookId: string): Promise<WebhookTarget | null> {
    const row = await this.db.webhooks.findFirst({
      where: { id: webhookId, deletedAt: null },
      select: targetSelect,
    });
    return row ? this.toTarget(row) : null;
  }

  async createDeliveries(
    serverId: string,
    payload: WebhookPayload,
    webhookIds: string[],
    leaseUntil: Date,
  ): Promise<WebhookDeliveryJob[]> {
    const jobs = webhookIds.map((webhookId) => ({
      id: randomUUID(),
      webhookId,
      serverId,
      attempts: 0,
      payload,
    }));
    await this.db.webhookDeliveries.createMany({
      data: jobs.map((job) => ({
        id: job.id,
        webhookId: job.webhookId,
        serverId,
        eventId: payload.id,
        event: payload.type,
        payload: payload as unknown as Prisma.InputJsonValue,
        status: "sending",
        nextAttemptAt: leaseUntil,
      })),
    });
    return jobs;
  }

  async claimDue(
    serverIds: string[],
    now: Date,
    leaseUntil: Date,
    limit: number,
  ): Promise<WebhookDeliveryJob[]> {
    const due = await this.db.webhookDeliveries.findMany({
      where: {
        serverId: { in: serverIds },
        status: { in: ["pending", "sending"] },
        nextAttemptAt: { lte: now },
      },
      orderBy: { nextAttemptAt: "asc" },
      take: limit,
      select: {
        id: true,
        webhookId: true,
        serverId: true,
        attempts: true,
        payload: true,
        status: true,
        nextAttemptAt: true,
      },
    });

    const claimed: WebhookDeliveryJob[] = [];
    for (const row of due) {
      // Compare-and-set on the old lease, so two processes never send the same row
      const { count } = await this.db.webhookDeliveries.updateMany({
        where: {
          id: row.id,
          status: row.status,
          nextAttemptAt: row.nextAttemptAt,
        },
        data: { status: "sending", nextAttemptAt: leaseUntil },
      });
      if (count === 1) {
        claimed.push({
          id: row.id,
          webhookId: row.webhookId,
          serverId: row.serverId,
          attempts: row.attempts,
          payload: row.payload as unknown as WebhookPayload,
        });
      }
    }
    return claimed;
  }

  async saveAttempt(id: string, result: WebhookAttemptResult): Promise<void> {
    await this.db.webhookDeliveries.update({
      where: { id },
      data: {
        status: result.status,
        attempts: result.attempts,
        nextAttemptAt: result.nextAttemptAt,
        responseStatus: result.responseStatus,
        error: result.error?.slice(0, 1000) ?? null,
        durationMs: result.durationMs,
      },
    });
  }

  async prune(before: Date): Promise<number> {
    const { count } = await this.db.webhookDeliveries.deleteMany({
      where: {
        createdAt: { lt: before },
        status: { in: ["success", "failed"] },
      },
    });
    return count;
  }

  // A row that can't be decrypted (wrong SECRETS_KEY) is skipped rather than breaking every hook
  private toTarget(row: TargetRow): WebhookTarget | null {
    try {
      return {
        id: row.id,
        type: row.type as WebhookType,
        url: decryptServerCredential(row.url, this.secretsKey),
        secret: row.secret
          ? decryptServerCredential(row.secret, this.secretsKey)
          : null,
        events: parseWebhookEvents(row.events),
        enabled: row.enabled,
      };
    } catch {
      return null;
    }
  }
}
