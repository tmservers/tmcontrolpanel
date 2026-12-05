/** @jsxRuntime automatic */
/** @jsxImportSource maniatsx */
import { Manialink, render } from "maniatsx";
import { describe, expect, it } from "vitest";
import { CountryFlag } from "../src/ui/country-flag";
import {
  FLAG_ALPHABET,
  flagLoginToAccountId,
} from "../src/ui/country-flag-decode";

const page = render(
  <Manialink id="flag-test">
    <CountryFlag pos={[1, -2]} size={[4.5, 3]} login="v8vgGbx_TuKkBabAyn7nsQ" />
    <CountryFlag pos={[1, -6]} size={[4.5, 3]} />
    <CountryFlag size={[4.5, 3]} login="*fakeplayer1*" id="third" />
  </Manialink>,
);

const toLogin = (uuid: string) =>
  Buffer.from(uuid.replaceAll("-", ""), "hex").toString("base64url");

describe("CountryFlag", () => {
  it("renders a tmcp-flag quad carrying the login", () => {
    expect(page.match(/<quad\b[^>]*class="tmcp-flag"/g)).toHaveLength(3);
    expect(page).toMatch(
      /<quad\b[^>]*data-login="v8vgGbx_TuKkBabAyn7nsQ"[^>]*image="file:\/\/Media\/Flags\/WOR\.dds"/,
    );
    expect(page).toMatch(
      /<quad\b[^>]*id="third"[^>]*data-login="\*fakeplayer1\*"/,
    );
  });

  it("emits the shared script once for several flags", () => {
    expect(page.match(/<script>/g)).toHaveLength(1);
    for (const part of [
      "Text TmcpFlag_Decode(",
      "Void TmcpFlag_Resolve(",
      "declare Text[Text] TmcpFlag_Urls;",
      "TmcpFlag_Tick();",
    ]) {
      expect(page.split(part)).toHaveLength(2);
    }
    expect(page.match(/#Include "TextLib" as TL/g)).toHaveLength(1);
  });

  it("keeps the script safe for the XML comment wrapper", () => {
    const body = page.slice(
      page.indexOf("<script><!--") + 12,
      page.indexOf("--></script>"),
    );
    expect(body).not.toContain("--");
  });

  it("guards the manager lookups and releases the task", () => {
    expect(page).toContain("if (Zones == Null || Users == Null) return;");
    expect(page).toContain("if (Profile == Null) return;");
    expect(page).toContain("if (Task == Null) return;");
    expect(page).toContain("Zones.TaskResult_Release(FinishedId);");
    expect(page).toContain(
      'Page.GetClassChildren("tmcp-flag", Page.MainFrame, True);',
    );
  });

  it("matches the generated script snapshot", () => {
    const script = page.slice(
      page.indexOf("<script>"),
      page.indexOf("</script>") + 9,
    );
    expect(script).toMatchSnapshot();
  });
});

describe("flagLoginToAccountId (mirror of TmcpFlag_Decode)", () => {
  it("decodes the known account", () => {
    expect(flagLoginToAccountId("v8vgGbx_TuKkBabAyn7nsQ")).toBe(
      "bfcbe019-bc7f-4ee2-a405-a6c0ca7ee7b1",
    );
  });

  it("matches a base64url decoder for random accounts", () => {
    for (let i = 0; i < 200; i++) {
      const uuid = crypto.randomUUID();
      expect(flagLoginToAccountId(toLogin(uuid))).toBe(uuid);
    }
  });

  it("rejects logins that aren't accounts", () => {
    expect(flagLoginToAccountId("")).toBe("");
    expect(flagLoginToAccountId("short")).toBe("");
    expect(flagLoginToAccountId("*fakeplayer1*0123456789")).toBe("");
    expect(flagLoginToAccountId("v8vgGbx_TuKkBabAyn7ns!")).toBe("");
  });

  it("uses the same alphabet as the script's lookup", () => {
    expect(FLAG_ALPHABET).toHaveLength(64);
    expect(new Set(FLAG_ALPHABET).size).toBe(64);
    expect(page).toContain(
      `TmcpFlag_Alpha[TL::SubText("${FLAG_ALPHABET}", I, 1)]`,
    );
  });
});
