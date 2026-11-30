import type { PlayerManialinkPageAnswer } from "@tmcontrolpanel/shared";
import { describe, expect, it } from "vitest";
import { GAME_WINDOW_ID, GameWindows } from "../../src/core/game/game-windows";
import { ActionRouter } from "../../src/core/manialink/action-router";
import {
  ActionGroup,
  type ActionButton,
} from "../../src/core/manialink/components/action-group";
import { ManialinkService } from "../../src/core/manialink/manialink-service";
import type { ServerFileLister } from "../../src/core/ports";
import { FakeGbxSession } from "../fakes/fake-gbx";
import { testRenderer } from "../fakes/harness";
import { silentLogger } from "../fakes/logger";

const maps = Array.from({ length: 12 }, (_, i) => ({
  UId: `uid-${i}`,
  Name: `Map ${i}`,
  Author: `author${i}`,
  AuthorNickname: `Author ${i}`,
  FileName: `Campaign/Map${i}.Map.Gbx`,
}));
const params = [
  { Name: "S_PointsLimit", Desc: "Points limit", Type: "int", Default: 100 },
  { Name: "S_Ratio", Desc: "Ratio", Type: "float", Default: 1.5 },
  { Name: "S_UseClans", Desc: "Use clans", Type: "boolean", Default: false },
  { Name: "S_Title", Desc: "Title", Type: "text", Default: "" },
  ...Array.from({ length: 6 }, (_, i) => ({
    Name: `S_Extra${i}`,
    Desc: `Extra ${i}`,
    Type: "int",
    Default: 0,
  })),
];
const settings: Record<string, unknown> = {
  S_PointsLimit: 100,
  S_Ratio: 1.5,
  S_UseClans: false,
  S_Title: "Hello",
  S_Extra0: 0,
  S_Extra1: 0,
  S_Extra2: 0,
  S_Extra3: 0,
  S_Extra4: 0,
  S_Extra5: 0,
};
// Indexes in the fixture
const LIMIT = 0;
const CLANS = 2;
const SCRIPT = "Trackmania/TM_Cup_Online.Script.txt";

class FakeFiles implements ServerFileLister {
  scripts: string[] = [];
  maps: string[] = [];
  fail = false;
  calls: string[] = [];

  async listScripts(): Promise<string[]> {
    this.calls.push("scripts");
    if (this.fail) throw new Error("no file manager");
    return this.scripts;
  }

  async listMaps(): Promise<string[]> {
    this.calls.push("maps");
    if (this.fail) throw new Error("no file manager");
    return this.maps;
  }
}

function setup() {
  const gbx = new FakeGbxSession()
    .respond("GetMapList", maps)
    .respond("GetCurrentMapIndex", 0)
    .respond("GetNextMapIndex", 1)
    .respond("GetScriptName", {
      CurrentValue: "Trackmania/TM_Rounds_Online.Script.txt",
      NextValue: "Trackmania/TM_Rounds_Online.Script.txt",
    })
    .respond("GetModeScriptInfo", {
      Name: "Rounds",
      Description: "Rounds mode",
      ParamDescs: params,
    })
    .respond("GetModeScriptSettings", settings);
  const manialinks = new ManialinkService(gbx, silentLogger);
  const router = new ActionRouter(silentLogger);
  const deps = { renderer: testRenderer(), manialinks, actions: router };
  const realGroup = new ActionGroup(deps);
  const buttons: ActionButton[] = [];
  // Admin-only buttons render per connected admin, so record what was added
  const actionGroup = {
    add: (button: ActionButton) => {
      buttons.push(button);
      realGroup.add(button);
    },
  };
  const files = new FakeFiles();
  const game = new GameWindows({
    serverId: "server-1",
    gbx,
    actions: router,
    actionGroup,
    deps,
    isAdmin: (login) => login === "admin",
    files,
    log: silentLogger,
  });
  game.showButton();
  return { gbx, router, game, files, buttons };
}
type H = ReturnType<typeof setup>;

const calls = (h: H, method: string) => h.gbx.callsTo(method);
const windowXml = (h: H) => h.gbx.lastManialink(GAME_WINDOW_ID);
const entry = (name: string, value: string) => ({ Name: name, Value: value });

async function click(
  h: H,
  login: string,
  action: string,
  entries: { Name: string; Value: string }[] = [],
) {
  const answer: PlayerManialinkPageAnswer = {
    PlayerUid: 1,
    Login: login,
    Answer: `game-window-${action}`,
    Entries: entries,
  };
  await h.router.dispatch(answer);
}

async function openScriptTab(h: H) {
  await h.game.open("admin");
  await click(h, "admin", "tab-script");
}

describe("GameWindows", () => {
  it("adds an admin-only button and opens for admins only", async () => {
    const h = setup();
    expect(h.buttons).toEqual([
      expect.objectContaining({
        name: "game",
        action: "game-window-open",
        adminOnly: true,
      }),
    ]);

    await click(h, "p1", "open");
    await h.game.open("p1");
    expect(windowXml(h)).toBeNull();
    await click(h, "admin", "open");
    expect(windowXml(h)).toContain("Map 0");

    await click(h, "p1", "jump-0");
    expect(calls(h, "JumpToMapIdent")).toHaveLength(0);
  });

  it("ignores admin actions from a non-admin who has no window", async () => {
    const h = setup();
    await click(h, "p1", "open");
    expect(windowXml(h)).toBeNull();
    await click(h, "p1", "skip");
    expect(calls(h, "NextMap")).toHaveLength(0);
  });

  it("jumps to and queues the map of the clicked row", async () => {
    const h = setup();
    await h.game.open("admin");
    await click(h, "admin", "jump-3");
    expect(calls(h, "JumpToMapIdent").map((c) => c.params)).toEqual([
      ["uid-3"],
    ]);
    await click(h, "admin", "next-5");
    expect(calls(h, "SetNextMapIdent").map((c) => c.params)).toEqual([
      ["uid-5"],
    ]);
  });

  it("skips and restarts the map", async () => {
    const h = setup();
    await h.game.open("admin");
    await click(h, "admin", "skip");
    await click(h, "admin", "restart");
    expect(calls(h, "NextMap")).toHaveLength(1);
    expect(calls(h, "RestartMap")).toHaveLength(1);
  });

  it("sets the mode script from the select and ignores an empty value", async () => {
    const h = setup();
    await h.game.open("admin");
    await click(h, "admin", "set-script", [entry("script-name", SCRIPT)]);
    expect(calls(h, "SetScriptName").map((c) => c.params)).toEqual([[SCRIPT]]);

    await click(h, "admin", "set-script", [entry("script-name", "")]);
    expect(calls(h, "SetScriptName")).toHaveLength(1);
  });

  it("saves only changed settings with typed values", async () => {
    const h = setup();
    await openScriptTab(h);
    expect(windowXml(h)).toContain("S_PointsLimit");
    await click(h, "admin", `toggle-${CLANS}`);
    await click(h, "admin", "save", [entry(`setting-${LIMIT}`, "150")]);
    const saves = calls(h, "SetModeScriptSettings");
    expect(saves).toHaveLength(1);
    expect(saves[0].params).toEqual([{ S_PointsLimit: 150, S_UseClans: true }]);
  });

  it("marks an edit unsaved when the client sends the draft", async () => {
    const h = setup();
    await openScriptTab(h);
    // The client script reports edits through the draft action
    expect(windowXml(h)).toContain("game-setting");
    expect(windowXml(h)).toContain('TriggerPageAction("game-window-draft")');
    await click(h, "admin", "draft", [entry(`setting-${LIMIT}`, "150")]);
    expect(windowXml(h)).toContain("1 change");
    expect(calls(h, "SetModeScriptSettings")).toHaveLength(0);
  });

  it("rejects a non-integer value without saving", async () => {
    const h = setup();
    await openScriptTab(h);
    await click(h, "admin", "save", [entry(`setting-${LIMIT}`, "1.5")]);
    expect(calls(h, "SetModeScriptSettings")).toHaveLength(0);
    expect(windowXml(h)).toContain("must be a whole number");
  });

  it("discards the draft so a later save sends nothing", async () => {
    const h = setup();
    await openScriptTab(h);
    await click(h, "admin", `toggle-${CLANS}`);
    await click(h, "admin", "discard");
    await click(h, "admin", "save");
    expect(calls(h, "SetModeScriptSettings")).toHaveLength(0);
  });

  it("keeps a draft across settings pages", async () => {
    const h = setup();
    await openScriptTab(h);
    await click(h, "admin", "page-next", [entry(`setting-${LIMIT}`, "150")]);
    expect(windowXml(h)).toContain("9-10 of 10");
    await click(h, "admin", "page-prev");
    await click(h, "admin", "save");
    expect(calls(h, "SetModeScriptSettings").map((c) => c.params)).toEqual([
      [{ S_PointsLimit: 150 }],
    ]);
  });

  it("drops the window when the player disconnects", async () => {
    const h = setup();
    await h.game.open("admin");
    expect(windowXml(h)).not.toBeNull();
    h.game.forget("admin");
    // The window is hidden with an empty page for its id
    const last = [...h.gbx.sent]
      .reverse()
      .map(({ params }) => String(params[1] ?? params[0]))
      .find((xml) => xml.includes(`id="${GAME_WINDOW_ID}"`));
    expect(last).not.toContain("<label");
    await click(h, "admin", "jump-0");
    expect(calls(h, "JumpToMapIdent")).toHaveLength(0);
  });

  it("offers the server's own scripts from the file manager", async () => {
    const h = setup();
    h.files.scripts = ["MyScripts/Speedrun.Script.txt", SCRIPT];
    await h.game.open("admin");
    const xml = windowXml(h)!;
    expect(xml).toContain('text="Speedrun"');
    expect(xml).toContain('text="MyScripts/Speedrun.Script.txt"');
    // A built-in the file manager also lists appears once
    expect(
      xml.match(/text="Trackmania\/TM_Cup_Online.Script.txt"/g),
    ).toHaveLength(1);
    expect(h.files.calls).toEqual(["scripts"]);
  });

  it("falls back to the built-in scripts without a file manager", async () => {
    const h = setup();
    h.files.fail = true;
    await h.game.open("admin");
    const xml = windowXml(h)!;
    expect(xml).toContain('text="Rounds"');
    expect(xml).not.toContain('text="Server"');
    expect(xml).toMatch(/<entry[^>]*name="script-name"/);
  });

  it("adds server map files to the rotation and marks the ones already in it", async () => {
    const h = setup();
    h.files.maps = [
      "Campaign/Map0.Map.Gbx",
      "TMX/Lava.Map.Gbx",
      "TMX/Ice.Map.Gbx",
    ];
    await h.game.open("admin");
    expect(windowXml(h)).toContain('action="game-window-add-maps"');

    await click(h, "admin", "add-maps");
    const xml = windowXml(h)!;
    expect(xml).toContain('text="Lava.Map.Gbx"');
    expect(xml).toContain('text="In rotation"');
    // Map0 is in the rotation, so its buttons have no action
    expect(xml).not.toContain('action="game-window-add-0"');

    await click(h, "admin", "add-1");
    expect(calls(h, "AddMap").at(-1)?.params).toEqual(["TMX/Lava.Map.Gbx"]);
    await click(h, "admin", "insert-2");
    expect(calls(h, "InsertMap").at(-1)?.params).toEqual(["TMX/Ice.Map.Gbx"]);
  });

  it("filters the server map files", async () => {
    const h = setup();
    h.files.maps = [
      "Campaign/Map0.Map.Gbx",
      "TMX/Lava.Map.Gbx",
      "TMX/Ice.Map.Gbx",
    ];
    await h.game.open("admin");
    await click(h, "admin", "add-maps");
    await click(h, "admin", "filter", [entry("map-filter", "lava")]);
    const xml = windowXml(h)!;
    expect(xml).toContain('text="Lava.Map.Gbx"');
    expect(xml).not.toContain('text="Ice.Map.Gbx"');
  });

  it("hides Add maps without a file manager", async () => {
    const h = setup();
    h.files.fail = true;
    await h.game.open("admin");
    expect(windowXml(h)).not.toContain('action="game-window-add-maps"');
  });

  it("removes a map only after a second click, and never the current one", async () => {
    const h = setup();
    await h.game.open("admin");
    await click(h, "admin", "remove-3");
    expect(calls(h, "RemoveMap")).toHaveLength(0);
    expect(windowXml(h)).toContain('text="Confirm"');

    // Any other action cancels the pending removal
    await click(h, "admin", "refresh");
    await click(h, "admin", "remove-3");
    expect(calls(h, "RemoveMap")).toHaveLength(0);
    await click(h, "admin", "remove-3");
    expect(calls(h, "RemoveMap").at(-1)?.params).toEqual([
      "Campaign/Map3.Map.Gbx",
    ]);

    await click(h, "admin", "remove-0");
    await click(h, "admin", "remove-0");
    expect(calls(h, "RemoveMap")).toHaveLength(1);
    expect(windowXml(h)).toContain("be removed. Skip it first.");
  });
});
