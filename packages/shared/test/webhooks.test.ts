import { describe, expect, it } from "vitest";
import {
  panelEventBodySchema,
  parseWebhookEvents,
  webhookEventsSchema,
  webhookUrlProblem,
} from "../src/webhooks";

describe("webhookUrlProblem", () => {
  it("accepts Discord webhook URLs for Discord hooks only", () => {
    const url = "https://discord.com/api/webhooks/123/abc";
    expect(webhookUrlProblem(url, "discord")).toBeNull();
    expect(webhookUrlProblem(url, "generic")).toBeNull();
    expect(
      webhookUrlProblem("https://example.com/api/webhooks/1", "discord"),
    ).toMatch(/Discord/);
    expect(
      webhookUrlProblem("http://discord.com/api/webhooks/1/a", "discord"),
    ).toMatch(/Discord/);
  });

  it("rejects other schemes, credentials and garbage", () => {
    expect(webhookUrlProblem("ftp://example.com", "generic")).toMatch(/http/);
    expect(webhookUrlProblem("https://a:b@example.com", "generic")).toMatch(
      /password/,
    );
    expect(webhookUrlProblem("not a url", "generic")).toMatch(/valid/);
  });
});

describe("webhook events", () => {
  it("dedupes and requires at least one event", () => {
    expect(
      webhookEventsSchema.parse(["record.new", "record.new", "match.started"]),
    ).toEqual(["record.new", "match.started"]);
    expect(webhookEventsSchema.safeParse([]).success).toBe(false);
    expect(webhookEventsSchema.safeParse(["nope"]).success).toBe(false);
  });

  it("drops unknown stored events", () => {
    expect(parseWebhookEvents(["record.new", "gone", 3])).toEqual([
      "record.new",
    ]);
    expect(parseWebhookEvents(null)).toEqual([]);
  });

  it("validates panel event bodies", () => {
    expect(panelEventBodySchema.parse({ type: "server.connected" })).toEqual({
      type: "server.connected",
      data: {},
    });
    expect(panelEventBodySchema.safeParse({ type: "x" }).success).toBe(false);
  });
});
