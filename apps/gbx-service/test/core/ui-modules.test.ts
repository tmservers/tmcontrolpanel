import { describe, expect, it, vi } from "vitest";
import type { GbxConnection } from "../../src/core/gbx/connection";
import type { Logger } from "../../src/core/logger";
import { UiModules } from "../../src/core/server/ui-modules";
import { FakeClock, flush } from "../fakes/clock";
import { silentLogger } from "../fakes/logger";

function setup(
  options: {
    version?: string;
    script?: string;
    modules?: unknown;
    responseIdOffset?: number;
    repository?: { find: (serverId: string, script: string) => Promise<any[]> };
  } = {},
) {
  const clock = new FakeClock();
  const calls: Array<[string, ...unknown[]]> = [];
  let uiModules!: UiModules;
  const gbx: GbxConnection = {
    call: async (method: string): Promise<any> => {
      if (method === "GetScriptName") {
        const script =
          options.script ?? "Trackmania/TM_TimeAttack_Online.Script.txt";
        return { CurrentValue: script, NextValue: script };
      }
      throw new Error(`Unexpected GBX call: ${method}`);
    },
    callScript: async (method: string, ...params: unknown[]): Promise<any> => {
      calls.push([method, ...params]);
      const responseId = `${params[0]}${options.responseIdOffset && method === "Common.UIModules.GetProperties" ? "-other" : ""}`;
      const callbackName =
        method === "XmlRpc.GetApiVersion"
          ? "XmlRpc.ApiVersion"
          : "Common.UIModules.Properties";
      const response =
        method === "XmlRpc.GetApiVersion"
          ? { responseid: responseId, version: options.version ?? "3.2.0" }
          : {
              responseid: responseId,
              uimodules: options.modules ?? [
                {
                  id: "Race_Chrono",
                  position: [0, 0],
                  scale: 1,
                  visible: true,
                },
              ],
            };
      queueMicrotask(() =>
        uiModules.handleCallback("ManiaPlanet.ModeScriptCallbackArray", [
          callbackName,
          [JSON.stringify(response)],
        ]),
      );
    },
    multicall: async () => [],
    send: () => {},
  };
  uiModules = new UiModules({
    serverId: "server-1",
    gbx,
    clock,
    log: silentLogger,
    repository: options.repository,
  });
  return { uiModules, calls, clock };
}

describe("UiModules", () => {
  it("returns supported modules and script for a supported API version", async () => {
    const script = "Trackmania/TimeAttack.Script.txt";
    const { uiModules } = setup({
      script,
      modules: [
        { id: "Race_Chrono", position: [1, 2], scale: 1.5, visible: false },
      ],
    });
    expect(await uiModules.getState()).toEqual({
      supported: true,
      apiVersion: "3.2.0",
      script,
      modules: [
        { id: "Race_Chrono", position: [1, 2], scale: 1.5, visible: false },
      ],
    });
  });

  it("reads the version PyPlanet sets as a JSON array", async () => {
    const { uiModules } = setup({ version: '["3.7.0"]' });
    expect(await uiModules.getState()).toMatchObject({
      supported: true,
      apiVersion: "3.7.0",
    });
  });

  it("restores the defaults and then the saved layout", async () => {
    const { uiModules, calls } = setup({
      repository: {
        find: async () => [{ id: "Race_Chrono", visible: false }],
      },
    });
    await uiModules.restore();
    const methods = calls.map(([method]) => method);
    const reset = methods.indexOf("Common.UIModules.ResetProperties");
    expect(reset).toBeGreaterThan(-1);
    expect(
      methods.lastIndexOf("Common.UIModules.SetProperties"),
    ).toBeGreaterThan(reset);
  });

  it("does not query module properties below the minimum API version", async () => {
    const { uiModules, calls } = setup({ version: "3.1.0" });
    const state = await uiModules.getState();
    expect(state.supported).toBe(false);
    expect(state.modules).toEqual([]);
    expect(
      calls.some(([method]) => method === "Common.UIModules.GetProperties"),
    ).toBe(false);
  });

  it("ignores a mismatched response id and times out as unsupported", async () => {
    const { uiModules, calls, clock } = setup({ responseIdOffset: 1 });
    const statePromise = uiModules.getState();
    await flush();
    const propertyRequest = calls.find(
      ([method]) => method === "Common.UIModules.GetProperties",
    )!;
    const wrong = { responseid: `${propertyRequest[1]}-wrong`, uimodules: [] };
    expect(
      uiModules.handleCallback("ManiaPlanet.ModeScriptCallbackArray", [
        "Common.UIModules.Properties",
        [JSON.stringify(wrong)],
      ]),
    ).toBe(false);
    await clock.advance(3000);
    const state = await statePromise;
    expect(state.supported).toBe(false);
  });

  it("applies only to the current script and serializes scale overrides", async () => {
    const script = "Trackmania/TimeAttack.Script.txt";
    const other = setup({ script: "Other.Script.txt" });
    expect(
      await other.uiModules.apply(script, [{ id: "Race_Chrono", scale: 2 }]),
    ).toEqual({ applied: false });
    expect(
      other.calls.some(
        ([method]) => method === "Common.UIModules.SetProperties",
      ),
    ).toBe(false);

    const same = setup({ script });
    expect(
      await same.uiModules.apply(script, [{ id: "Race_Chrono", scale: 2 }]),
    ).toEqual({ applied: true });
    const setCall = same.calls.find(
      ([method]) => method === "Common.UIModules.SetProperties",
    )!;
    expect(JSON.parse(setCall[1] as string).uimodules).toContainEqual(
      expect.objectContaining({ id: "Race_Chrono", scale_update: true }),
    );
  });

  it("resets all module ids when no ids are specified", async () => {
    const script = "Trackmania/TimeAttack.Script.txt";
    const { uiModules, calls } = setup({
      script,
      modules: [{ id: "Race_Chrono" }, { id: "Round_Points" }],
    });
    expect(await uiModules.reset(script, [])).toEqual({ applied: true });
    const resetCall = calls.find(
      ([method]) => method === "Common.UIModules.ResetProperties",
    )!;
    expect(JSON.parse(resetCall[1] as string).uimodules).toEqual(
      expect.arrayContaining(["Race_Chrono", "Round_Points"]),
    );
  });

  it("reapplies saved overrides and tolerates empty or failing repositories", async () => {
    const repository = {
      find: vi.fn(async () => [{ id: "Race_Chrono", visible: false }]),
    };
    const { uiModules, calls } = setup({ repository });
    await uiModules.reapply();
    expect(
      calls.some(([method]) => method === "Common.UIModules.SetProperties"),
    ).toBe(true);

    const empty = setup({ repository: { find: async () => [] } });
    await empty.uiModules.reapply();
    expect(
      empty.calls.some(
        ([method]) => method === "Common.UIModules.SetProperties",
      ),
    ).toBe(false);

    const warn = vi.fn();
    const broken = setup({
      repository: {
        find: async () => {
          throw new Error("repository unavailable");
        },
      },
    });
    (broken.uiModules as any).deps.log = { ...silentLogger, warn } as Logger;
    await expect(broken.uiModules.reapply()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it("hides plugin modules, restores saved overrides when removed, and wins over layouts", async () => {
    const script = "Trackmania/TimeAttack.Script.txt";
    const repository = {
      find: async () => [{ id: "Race_Record", visible: true }],
    };
    const { uiModules, calls } = setup({ script, repository });
    const payloads = (method: string) =>
      calls
        .filter(([name]) => name === method)
        .map(([, payload]) => JSON.parse(payload as string));

    await uiModules.setPluginHidden(["Race_Record"]);
    expect(payloads("Common.UIModules.SetProperties").at(-1).uimodules).toEqual(
      [expect.objectContaining({ id: "Race_Record", visible: false })],
    );
    calls.length = 0;
    await uiModules.setPluginHidden([]);
    expect(
      payloads("Common.UIModules.ResetProperties").at(-1).uimodules,
    ).toContain("Race_Record");
    expect(payloads("Common.UIModules.SetProperties").at(-1).uimodules).toEqual(
      [expect.objectContaining({ id: "Race_Record", visible: true })],
    );

    await uiModules.setPluginHidden(["Race_Record"]);
    calls.length = 0;
    await uiModules.reapply();
    const reapplySets = payloads("Common.UIModules.SetProperties");
    expect(reapplySets.at(-1).uimodules).toEqual([
      expect.objectContaining({ id: "Race_Record", visible: false }),
    ]);

    calls.length = 0;
    await uiModules.apply(script, [{ id: "Race_Record", visible: true }]);
    const applySets = payloads("Common.UIModules.SetProperties");
    expect(applySets[0].uimodules).toEqual([
      expect.objectContaining({ id: "Race_Record", visible: true }),
    ]);
    expect(applySets.at(-1).uimodules).toEqual([
      expect.objectContaining({ id: "Race_Record", visible: false }),
    ]);
  });
});
