import {
  isPrivateAddress,
  publicLookup,
} from "@tmcontrolpanel/shared/public-fetch";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import type { WebhookHttpRequest, WebhookSender } from "../../core/ports";

const MAX_RESPONSE_BYTES = 64 * 1024;

function blocked(message: string): Error {
  return Object.assign(new Error(message), { code: "EBLOCKED" });
}

// POSTs webhooks without following redirects. Hosts resolving to private addresses are refused
// unless listed in WEBHOOK_ALLOWED_PRIVATE_HOSTS ("*" allows every host).
export class HttpWebhookSender implements WebhookSender {
  private readonly allowAll: boolean;
  private readonly allowed: Set<string>;

  constructor(allowedPrivateHosts: string[] = []) {
    const hosts = allowedPrivateHosts.map((host) => host.trim().toLowerCase());
    this.allowAll = hosts.includes("*");
    this.allowed = new Set(hosts.filter(Boolean));
  }

  send(input: WebhookHttpRequest): Promise<{ status: number; body: string }> {
    let url: URL;
    try {
      url = this.checkUrl(input.url);
    } catch (error) {
      return Promise.reject(error);
    }
    const trusted = this.isTrusted(url);
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;

    return new Promise((resolve, reject) => {
      const req = request(
        url,
        {
          method: "POST",
          headers: {
            ...input.headers,
            "content-length": String(Buffer.byteLength(input.body)),
          },
          // Checked at connect time, so a rebinding name can't slip past
          ...(trusted ? {} : { lookup: publicLookup as never }),
          timeout: input.timeoutMs,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let size = 0;
          res.on("data", (chunk: Buffer) => {
            // Only a snippet of the answer is kept for the log
            if (size >= MAX_RESPONSE_BYTES) return;
            size += chunk.length;
            chunks.push(chunk);
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: Buffer.concat(chunks)
                .subarray(0, MAX_RESPONSE_BYTES)
                .toString("utf8"),
            }),
          );
          res.on("error", reject);
        },
      );
      const fail = () =>
        req.destroy(new Error(`No answer within ${input.timeoutMs / 1000} s`));
      const deadline = setTimeout(fail, input.timeoutMs);
      req.on("timeout", fail);
      req.on("error", reject);
      req.on("close", () => clearTimeout(deadline));
      req.end(input.body);
    });
  }

  private checkUrl(input: string): URL {
    const url = new URL(input);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw blocked("Only http:// and https:// URLs are allowed");
    if (url.username || url.password)
      throw blocked("URLs with credentials are not allowed");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const trusted = this.isTrusted(url);
    // Node skips the lookup for IP literals, so those are checked here
    if (!trusted && isIP(host) !== 0 && isPrivateAddress(host))
      throw blocked(`${host} is a private address`);
    return url;
  }

  private isTrusted(url: URL): boolean {
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return this.allowAll || this.allowed.has(host);
  }
}
