import { describe, expect, it, vi } from "vitest";
import type { GbxConnection } from "../../src/core/gbx/connection";
import { LiveState } from "../../src/core/live/live-state";
import type { LocalRecord, MapRecord } from "../../src/core/ports";
import { MatchRecorder } from "../../src/core/server/match-recorder";
import { silentLogger } from "../fakes/logger";

const map: MapRecord = {
  id: "m1",
  uid: "uid",
  name: "Map",
  fileName: "map.Map.Gbx",
  author: "author",
  authorNickname: "Author",
  thumbnailUrl: null,
  uploadCheck: null,
};
function setup(
  options: {
    previous?: LocalRecord | null;
    callback?: boolean;
    failSave?: boolean;
  } = {},
) {
  const state = new LiveState();
  state.activeMapRecord = map;
  const previous = options.previous ?? null;
  const records = {
    save: vi.fn(async () => {
      if (options.failSave) throw Error("save failed");
    }),
    detachFinishes: vi.fn(async () => {}),
    findLocalRecord: vi.fn(async () => previous),
    findPlayerRecords: vi.fn(async () => []),
    findTopRecords: vi.fn(async () => []),
  };
  const onServerRecord = vi.fn();
  const recorder = new MatchRecorder({
    serverId: "s1",
    state,
    gbx: {} as GbxConnection,
    matches: { create: vi.fn(async () => ({ id: "match" })) },
    records,
    users: { ensureExists: vi.fn(async () => {}) },
    syncMap: vi.fn(async () => {}),
    log: silentLogger,
    ...(options.callback === false ? {} : { onServerRecord }),
  });
  return { recorder, records, onServerRecord };
}
const finish = (login: string, time: number) =>
  ({ login, racetime: time, curracecheckpoints: [] }) as never;

describe("MatchRecorder server record callbacks", () => {
  it("reports first and faster records with the previous record", async () => {
    const first = setup();
    await first.recorder.recordFinish(finish("a", 1000));
    expect(first.onServerRecord).toHaveBeenCalledWith({
      map,
      login: "a",
      time: 1000,
      previous: null,
    });
    const prior = { login: "b", time: 1200, nickName: "Bee" };
    const next = setup({ previous: prior });
    await next.recorder.recordFinish(finish("a", 1000));
    expect(next.onServerRecord).toHaveBeenCalledWith({
      map,
      login: "a",
      time: 1000,
      previous: prior,
    });
  });
  it("does not report slower finishes, missing callbacks, or failed saves", async () => {
    const slower = setup({
      previous: { login: "b", time: 900, nickName: null },
    });
    await slower.recorder.recordFinish(finish("a", 1000));
    expect(slower.onServerRecord).not.toHaveBeenCalled();
    const unset = setup({ callback: false });
    await unset.recorder.recordFinish(finish("a", 1000));
    expect(unset.records.findLocalRecord).not.toHaveBeenCalled();
    const failed = setup({ failSave: true });
    await failed.recorder.recordFinish(finish("a", 1000));
    expect(failed.onServerRecord).not.toHaveBeenCalled();
  });
});
