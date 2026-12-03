import { describe, expect, it } from "vitest";
import { loginToAccountId } from "../src/accounts";

describe("loginToAccountId", () => {
  it("decodes a login to its account UUID", () => {
    const accountId = "5b4d42f4-c2de-407d-b367-cbff3fe817bc";
    const login = Buffer.from(accountId.replace(/-/g, ""), "hex").toString(
      "base64url",
    );
    expect(loginToAccountId(login)).toBe(accountId);
  });

  it("returns null for logins that aren't account ids", () => {
    expect(loginToAccountId("*fakeplayer1*")).toBeNull();
    expect(loginToAccountId("oldstylelogin")).toBeNull();
    expect(loginToAccountId("")).toBeNull();
  });
});
