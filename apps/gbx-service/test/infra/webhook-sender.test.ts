import { once } from "node:events";
import { createServer } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { HttpWebhookSender } from "../../src/infra/http/webhook-sender";

describe("HttpWebhookSender", () => {
  it.each(["http://127.0.0.1/", "http://[::1]/", "http://10.0.0.5/"])(
    "blocks private URL %s without network access",
    async (url) => {
      await expect(
        new HttpWebhookSender().send({
          url,
          headers: {},
          body: "",
          timeoutMs: 50,
        }),
      ).rejects.toMatchObject({ code: "EBLOCKED" });
    },
  );

  it("allows listed hosts and wildcard, sends POST headers/body, and does not follow redirects", async () => {
    const received: {
      method?: string;
      body: string;
      headers: Record<string, string | string[] | undefined>;
    }[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        received.push({
          method: req.method,
          body: Buffer.concat(chunks).toString(),
          headers: req.headers,
        });
        res.statusCode = 302;
        res.setHeader("location", "/next");
        res.end("redirect");
      });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("no listener");
      const url = `http://127.0.0.1:${address.port}/hook`;
      for (const allow of [["127.0.0.1"], ["*"]]) {
        const response = await new HttpWebhookSender(allow).send({
          url,
          headers: { "x-test": "yes" },
          body: '{"ok":true}',
          timeoutMs: 1000,
        });
        expect(response.status).toBe(302);
      }
      expect(received).toHaveLength(2);
      expect(received[0]).toMatchObject({
        method: "POST",
        body: '{"ok":true}',
      });
      expect(received[0].headers["x-test"]).toBe("yes");
    } finally {
      server.close();
      await once(server, "close");
    }
  });

  it("rejects URL credentials", async () => {
    const send = vi.fn();
    await expect(
      new HttpWebhookSender().send({
        url: "http://user:pass@example.test/",
        headers: {},
        body: "",
        timeoutMs: 20,
      }),
    ).rejects.toMatchObject({ code: "EBLOCKED" });
    expect(send).not.toHaveBeenCalled();
  });
});
