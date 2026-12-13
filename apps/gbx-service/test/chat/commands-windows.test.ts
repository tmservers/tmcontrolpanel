import type { PlayerManialinkPageAnswer } from "@tmcontrolpanel/shared";
import { describe, expect, it } from "vitest";
import { CODRIVER_HELP } from "../../src/core/chat/codriver-command";
import type { CommandEntry } from "../../src/core/chat/command-catalog";
import {
  COMMANDS_WINDOW_ID,
  CommandsWindows,
  DESCRIPTION_MAX,
  shortDescription,
} from "../../src/core/chat/commands-windows";
import { ActionRouter } from "../../src/core/manialink/action-router";
import { ManialinkService } from "../../src/core/manialink/manialink-service";
import { FakeGbxSession } from "../fakes/fake-gbx";
import { testRenderer } from "../fakes/harness";
import { silentLogger } from "../fakes/logger";

const panel: CommandEntry[] = Array.from({ length: 10 }, (_, i) => ({
  usage: `/panel${i}`,
  description: `Panel ${i}`,
  kind: "panel",
  source: "Panel",
}));
const staff: CommandEntry[] = Array.from({ length: 8 }, (_, i) => ({
  usage: `//staff${i}`,
  description: `Staff ${i}`,
  kind: "staff",
  source: "Moderator",
}));
const plugin: CommandEntry[] = [
  { usage: "/pause", description: "", kind: "plugin", source: "Pauser" },
];

function setup(entries: CommandEntry[]) {
  const gbx = new FakeGbxSession();
  const manialinks = new ManialinkService(gbx, silentLogger);
  const router = new ActionRouter(silentLogger);
  const deps = { renderer: testRenderer(), manialinks, actions: router };
  const windows = new CommandsWindows({
    deps,
    actions: router,
    entries: async () => entries,
    log: silentLogger,
  });
  return { gbx, router, windows };
}

const click = (h: ReturnType<typeof setup>, login: string, action: string) =>
  h.router.dispatch({
    PlayerUid: 1,
    Login: login,
    Answer: `commands-window-${action}`,
    Entries: [],
  } as PlayerManialinkPageAnswer);

describe("shortDescription", () => {
  it("keeps the first clause of long help texts", () => {
    expect(shortDescription(CODRIVER_HELP.co)).toBe(
      "asks Codriver, the experimental AI assistant",
    );
    expect(shortDescription(CODRIVER_HELP["co+"])).toBe(
      "adds a part to a long Codriver request",
    );
    expect(shortDescription(CODRIVER_HELP.feedback)).toBe(
      "adds a note to your latest Codriver request",
    );
  });

  it("cuts long clauses at a word and keeps short ones as they are", () => {
    const cut = shortDescription("word ".repeat(30).trim());
    expect(cut.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(cut).toMatch(/word…$/);
    expect(shortDescription("skips to the next map")).toBe(
      "skips to the next map",
    );
  });
});

describe("CommandsWindows", () => {
  it("pages the list 14 rows at a time", async () => {
    const h = setup([...panel, ...staff, ...plugin]);
    await h.windows.open("p1");
    expect(h.gbx.lastManialink(COMMANDS_WINDOW_ID)).toContain("/panel0");
    let data = h.windows.dataFor("p1")!;
    expect(data.rows).toHaveLength(14);
    expect(data.pager).toMatchObject({ from: 1, to: 14, total: 19 });
    await click(h, "p1", "page-next");
    data = h.windows.dataFor("p1")!;
    expect(data.rows).toHaveLength(5);
    expect(data.pager).toMatchObject({ page: 2, hasNext: false });
    await click(h, "p1", "page-next");
    expect(h.windows.dataFor("p1")!.pager.page).toBe(2);
    await click(h, "p1", "page-prev");
    expect(h.windows.dataFor("p1")!.pager.page).toBe(1);
  });

  it("filters by tab and resets to page 1", async () => {
    const h = setup([...panel, ...staff, ...plugin]);
    await h.windows.open("p1");
    await click(h, "p1", "page-next");
    await click(h, "p1", "filter-staff");
    let data = h.windows.dataFor("p1")!;
    expect(data.rows.map((r) => r.usage)).toHaveLength(8);
    expect(data.rows.every((r) => r.usage.startsWith("//"))).toBe(true);
    expect(data.pager.page).toBe(1);
    await click(h, "p1", "filter-plugin");
    data = h.windows.dataFor("p1")!;
    expect(data.rows).toEqual([
      { usage: "/pause", description: "", source: "Pauser" },
    ]);
  });

  it("hides the staff tab without staff entries", async () => {
    const h = setup([...panel, ...plugin]);
    await h.windows.open("p1");
    expect(h.windows.dataFor("p1")!.tabs.map((t) => t.title)).toEqual([
      "All",
      "Panel",
      "Plugins",
    ]);
    await click(h, "p1", "filter-staff");
    expect(h.windows.dataFor("p1")!.filter).toBe("all");
    const staffy = setup([...panel, ...staff]);
    await staffy.windows.open("p1");
    expect(staffy.windows.dataFor("p1")!.tabs.map((t) => t.title)).toContain(
      "Staff",
    );
  });

  it("re-opens from page 1 and ignores logins without a window", async () => {
    const h = setup([...panel, ...staff]);
    await click(h, "ghost", "page-next");
    await click(h, "ghost", "filter-panel");
    expect(h.windows.dataFor("ghost")).toBeNull();
    expect(h.gbx.lastManialink(COMMANDS_WINDOW_ID)).toBeNull();
    await h.windows.open("p1");
    await click(h, "p1", "page-next");
    await h.windows.open("p1");
    expect(h.windows.dataFor("p1")!.pager.page).toBe(1);
    h.windows.reset();
    expect(h.windows.dataFor("p1")).toBeNull();
  });
});
