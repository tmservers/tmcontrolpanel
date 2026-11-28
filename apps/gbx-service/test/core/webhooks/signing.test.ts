import { describe, expect, it } from "vitest";
import { signWebhook, verifyWebhook } from "../../../src/core/webhooks/signing";

describe("webhook signing", () => {
  it("verifies a signature for the timestamp and body", () => {
    const signature = signWebhook("secret", 123, '{"ok":true}');
    expect(verifyWebhook("secret", 123, '{"ok":true}', signature)).toBe(true);
    expect(verifyWebhook("secret", 124, '{"ok":true}', signature)).toBe(false);
    expect(verifyWebhook("secret", 123, "{}", signature)).toBe(false);
  });
});
