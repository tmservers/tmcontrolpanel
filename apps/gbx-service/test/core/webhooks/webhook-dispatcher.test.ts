import { describe, expect, it, vi } from "vitest";
import type {
  WebhookAttemptResult,
  WebhookDeliveryJob,
  WebhookHttpRequest,
  WebhookRepository,
  WebhookTarget,
} from "../../../src/core/ports";
import {
  DELIVERY_HEADER,
  EVENT_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifyWebhook,
} from "../../../src/core/webhooks/signing";
import {
  MAX_ATTEMPTS,
  RETRY_DELAYS_MS,
  WebhookDispatcher,
} from "../../../src/core/webhooks/webhook-dispatcher";
import { FakeClock, flush } from "../../fakes/clock";
import { silentLogger } from "../../fakes/logger";

const target = (
  id: string,
  events = ["server.connected"],
  type: "generic" | "discord" = "generic",
): WebhookTarget => ({
  id,
  type,
  url: "https://hooks.example.test",
  secret: "secret",
  events,
  enabled: true,
});

class MemoryWebhooks implements WebhookRepository {
  targets: WebhookTarget[] = [];
  jobs: WebhookDeliveryJob[] = [];
  attempts = new Map<string, WebhookAttemptResult>();
  findTargets = vi.fn(async () => this.targets);
  findById = vi.fn(
    async (id: string) => this.targets.find((item) => item.id === id) ?? null,
  );
  claimDue = vi.fn(async (ids: string[]) =>
    this.jobs.filter((job) => ids.includes(job.serverId)),
  );
  prune = vi.fn(async () => 0);
  async createDeliveries(
    serverId: string,
    payload: WebhookDeliveryJob["payload"],
    ids: string[],
  ): Promise<WebhookDeliveryJob[]> {
    const jobs = ids.map((webhookId, i) => ({
      id: `d${this.jobs.length + i}`,
      webhookId,
      serverId,
      attempts: 0,
      payload,
    }));
    this.jobs.push(...jobs);
    return jobs;
  }
  async saveAttempt(id: string, result: WebhookAttemptResult) {
    this.attempts.set(id, result);
  }
}

function setup(
  response: (
    request: WebhookHttpRequest,
  ) => Promise<{ status: number; body: string }> = async () => ({
    status: 204,
    body: "",
  }),
) {
  const clock = new FakeClock();
  const repo = new MemoryWebhooks();
  const requests: WebhookHttpRequest[] = [];
  const sender = {
    send: vi.fn(async (request: WebhookHttpRequest) => {
      requests.push(request);
      return response(request);
    }),
  };
  const owned = ["s1"];
  let id = 0;
  const dispatcher = new WebhookDispatcher({
    repo,
    sender,
    clock,
    log: silentLogger,
    ownedServerIds: () => owned,
    newId: () => `p${++id}`,
  });
  return { dispatcher, repo, sender, requests, clock, owned };
}

describe("WebhookDispatcher", () => {
  it("ignores unowned servers and queues only subscribed targets with verifiable generic headers", async () => {
    const ctx = setup();
    ctx.repo.targets = [target("yes"), target("no", ["server.disconnected"])];
    ctx.dispatcher.emit("other", "Other", "server.connected", {});
    await flush();
    expect(ctx.repo.findTargets).not.toHaveBeenCalled();
    ctx.dispatcher.emit("s1", "Server", "server.connected", {});
    await flush();
    expect(ctx.repo.jobs).toHaveLength(1);
    expect(ctx.repo.jobs[0].webhookId).toBe("yes");
    const request = ctx.requests[0];
    const timestamp = Number(request.headers[TIMESTAMP_HEADER]);
    expect(request.headers[EVENT_HEADER]).toBe("server.connected");
    expect(request.headers[DELIVERY_HEADER]).toBe("d0");
    expect(timestamp).toBe(Math.floor(ctx.clock.now() / 1000));
    expect(
      verifyWebhook(
        "secret",
        timestamp,
        request.body,
        request.headers[SIGNATURE_HEADER],
      ),
    ).toBe(true);
    expect(ctx.repo.attempts.get("d0")?.status).toBe("success");
  });

  it("delivers map.changed only to targets subscribed to it", async () => {
    const ctx = setup();
    ctx.repo.targets = [target("maps", ["map.changed"]), target("other")];
    ctx.dispatcher.emit("s1", "Server", "map.changed", {
      mapUid: "uid-2",
      mapName: "Next",
      previousMapUid: "uid-1",
      previousMapName: "Old",
    });
    await flush();
    expect(ctx.repo.jobs.map((job) => job.webhookId)).toEqual(["maps"]);
    expect(ctx.requests[0].headers[EVENT_HEADER]).toBe("map.changed");
    expect(JSON.parse(ctx.requests[0].body).data.previousMapUid).toBe("uid-1");
  });

  it("omits signatures for Discord hooks and caches targets until invalidated", async () => {
    const ctx = setup();
    ctx.repo.targets = [target("discord", ["server.connected"], "discord")];
    for (let i = 0; i < 2; i++) {
      ctx.dispatcher.emit("s1", null, "server.connected", {});
      await flush();
    }
    expect(ctx.repo.findTargets).toHaveBeenCalledTimes(1);
    expect(ctx.requests[0].headers[SIGNATURE_HEADER]).toBeUndefined();
    ctx.dispatcher.invalidate("s1");
    ctx.dispatcher.emit("s1", null, "server.connected", {});
    await flush();
    expect(ctx.repo.findTargets).toHaveBeenCalledTimes(2);
  });

  it("retries 500, rejects 404, honors retry_after, blocked sender errors, and attempt limits", async () => {
    const a = setup(async () => ({ status: 500, body: "bad" }));
    a.repo.targets = [target("w")];
    a.dispatcher.emit("s1", null, "server.connected", {});
    await flush();
    expect(a.repo.attempts.get("d0")?.status).toBe("pending");
    expect(a.repo.attempts.get("d0")?.nextAttemptAt?.getTime()).toBe(
      a.clock.now() + RETRY_DELAYS_MS[0],
    );
    const b = setup(async () => ({ status: 404, body: "gone" }));
    b.repo.targets = [target("w")];
    b.dispatcher.emit("s1", null, "server.connected", {});
    await flush();
    expect(b.repo.attempts.get("d0")?.status).toBe("failed");
    const c = setup(async () => ({ status: 429, body: '{"retry_after":120}' }));
    c.repo.targets = [target("w")];
    c.dispatcher.emit("s1", null, "server.connected", {});
    await flush();
    expect(
      c.repo.attempts.get("d0")?.nextAttemptAt?.getTime(),
    ).toBeGreaterThanOrEqual(c.clock.now() + 120000);
    for (const code of ["EBLOCKED", "EPRIVATE"]) {
      const d = setup(async () => {
        throw Object.assign(new Error("blocked"), { code });
      });
      d.repo.targets = [target("w")];
      d.dispatcher.emit("s1", null, "server.connected", {});
      await flush();
      expect(d.repo.attempts.get("d0")?.status).toBe("failed");
    }
    const e = setup(async () => ({ status: 500, body: "bad" }));
    e.repo.targets = [target("w")];
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const job = {
        ...({
          id: "retry",
          webhookId: "w",
          serverId: "s1",
          payload: {
            id: "p",
            type: "server.connected",
            occurredAt: "",
            server: { id: "s1", name: null },
            data: {},
          },
        } as WebhookDeliveryJob),
        attempts: attempt,
      };
      e.repo.targets = [target("w")];
      await (e.dispatcher as any).deliver(job);
    }
    expect(e.repo.attempts.get("retry")?.status).toBe("failed");
  });

  it("sweeps only owned jobs, re-reads targets, fails removed hooks, and test sends without creating rows", async () => {
    const ctx = setup();
    ctx.repo.jobs = [
      {
        id: "mine",
        webhookId: "gone",
        serverId: "s1",
        attempts: 0,
        payload: {
          id: "p",
          type: "server.connected",
          occurredAt: "",
          server: { id: "s1", name: null },
          data: {},
        },
      },
      {
        id: "theirs",
        webhookId: "x",
        serverId: "s2",
        attempts: 0,
        payload: {
          id: "p",
          type: "server.connected",
          occurredAt: "",
          server: { id: "s2", name: null },
          data: {},
        },
      },
    ];
    await ctx.dispatcher.sweep();
    expect(ctx.repo.claimDue).toHaveBeenCalledWith(
      ["s1"],
      expect.any(Date),
      expect.any(Date),
      50,
    );
    expect(ctx.repo.findById).toHaveBeenCalledWith("gone");
    expect(ctx.repo.attempts.get("mine")?.status).toBe("failed");
    ctx.repo.targets = [target("live")];
    const result = await ctx.dispatcher.test("live");
    expect(result).toMatchObject({ ok: true, status: 204 });
    expect(ctx.repo.jobs).toHaveLength(2);
  });
});
