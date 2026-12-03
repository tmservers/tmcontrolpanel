import { describe, expect, it } from "vitest";
import {
  diffSnapshots,
  isEmptySnapshotDiff,
  snapshotDataSchema,
  snapshotSectionsSchema,
  type ServerSnapshotData,
} from "../src/snapshots";
const base: ServerSnapshotData = {
  version: 1,
  server: { name: "Server", maxPlayers: 16 },
  game: { script: "Script", settings: { rounds: 5 } },
  maps: [
    { file: "a", uid: "a", name: "A" },
    { file: "b", uid: "b", name: "B" },
  ],
  plugins: [
    {
      pluginId: "p1",
      slug: "one",
      enabled: true,
      version: "1",
      config: { nested: { a: 1, b: 2 } },
    },
    { pluginId: "p2", slug: "two", enabled: true, version: "1", config: {} },
  ],
};
const copy = (
  changes: Partial<ServerSnapshotData> = {},
): ServerSnapshotData => ({ ...base, ...changes });
describe("snapshot diff", () => {
  it("treats identical snapshots as empty", () => {
    const d = diffSnapshots(base, copy());
    expect(isEmptySnapshotDiff(d)).toBe(true);
  });
  it("ignores plugin config key order", () => {
    expect(
      diffSnapshots(
        base,
        copy({
          plugins: [
            { ...base.plugins[0], config: { nested: { b: 2, a: 1 } } },
            base.plugins[1],
          ],
        }),
      ).plugins,
    ).toEqual([]);
  });
  it("reports server changes and missing keys as null", () => {
    expect(
      diffSnapshots(base, copy({ server: { name: "Changed", extra: "yes" } }))
        .server,
    ).toEqual([
      { key: "name", before: "Server", after: "Changed" },
      { key: "maxPlayers", before: 16, after: null },
      { key: "extra", before: null, after: "yes" },
    ]);
  });
  it("lists script before setting changes", () => {
    expect(
      diffSnapshots(
        base,
        copy({ game: { script: "New", settings: { rounds: 7 } } }),
      ).game.map((x) => x.key),
    ).toEqual(["script", "rounds"]);
  });
  it("reports map additions and removals by file", () => {
    expect(
      diffSnapshots(
        base,
        copy({ maps: [base.maps[1], { file: "c", uid: "c", name: "C" }] }),
      ).maps,
    ).toEqual({
      added: [{ file: "c", uid: "c", name: "C" }],
      removed: [base.maps[0]],
      changed: [],
      reordered: false,
    });
  });
  it("reports files that hold another map as changed", () => {
    const swapped = { ...base.maps[0], uid: "other", name: "Other" };
    const diff = diffSnapshots(base, copy({ maps: [swapped, base.maps[1]] }));
    expect(diff.maps.changed).toEqual([swapped]);
    expect(diff.maps.added).toEqual([]);
    expect(isEmptySnapshotDiff(diff)).toBe(false);
  });
  it("detects reorder only among maps present on both sides", () => {
    expect(
      diffSnapshots(
        base,
        copy({ maps: [...base.maps, { file: "c", uid: "c", name: "C" }] }),
      ).maps.reordered,
    ).toBe(false);
    expect(
      diffSnapshots(base, copy({ maps: [...base.maps].reverse() })).maps
        .reordered,
    ).toBe(true);
  });
  it("reports plugin add/remove/change and omits unchanged plugins", () => {
    const p = {
      ...base.plugins[0],
      enabled: false,
      version: "2",
      config: { nested: { a: 3 }, extra: true },
    };
    expect(
      diffSnapshots(
        base,
        copy({
          plugins: [
            p,
            {
              pluginId: "p3",
              slug: "three",
              enabled: true,
              version: null,
              config: null,
            },
          ],
        }),
      ).plugins,
    ).toEqual([
      {
        pluginId: "p1",
        slug: "one",
        kind: "changed",
        changes: [
          { key: "enabled", before: true, after: false },
          { key: "version", before: "1", after: "2" },
          { key: "config.nested", before: { a: 1, b: 2 }, after: { a: 3 } },
          { key: "config.extra", before: null, after: true },
        ],
      },
      { pluginId: "p2", slug: "two", kind: "removed", changes: [] },
      { pluginId: "p3", slug: "three", kind: "added", changes: [] },
    ]);
  });
});
describe("snapshot schemas", () => {
  it("accepts valid data and rejects version 2", () => {
    expect(snapshotDataSchema.safeParse(base).success).toBe(true);
    expect(snapshotDataSchema.safeParse({ ...base, version: 2 }).success).toBe(
      false,
    );
  });
  it("dedupes sections and rejects empty array", () => {
    expect(snapshotSectionsSchema.parse(["server", "maps", "server"])).toEqual([
      "server",
      "maps",
    ]);
    expect(snapshotSectionsSchema.safeParse([]).success).toBe(false);
  });
});
