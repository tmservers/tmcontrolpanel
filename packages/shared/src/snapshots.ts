import { z } from "zod";

// Server configuration snapshots: the stored data, its validation and the diff between two

export const SNAPSHOT_SECTIONS = ["server", "game", "maps", "plugins"] as const;
export type SnapshotSection = (typeof SNAPSHOT_SECTIONS)[number];

export const SNAPSHOT_SECTION_LABELS: Record<SnapshotSection, string> = {
  server: "Server settings",
  game: "Mode and mode settings",
  maps: "Map list",
  plugins: "Plugin settings",
};

// Which individual changes to apply; a part left out applies everything in it
export const snapshotSelectionSchema = z
  .object({
    server: z.array(z.string().max(200)).max(500).optional(),
    game: z
      .object({
        script: z.boolean(),
        settings: z.array(z.string().max(200)).max(1000),
      })
      .optional(),
    maps: z
      .object({
        add: z.array(z.string().max(1000)).max(10000),
        remove: z.array(z.string().max(1000)).max(10000),
        replace: z.array(z.string().max(1000)).max(10000).optional(),
        reorder: z.boolean(),
      })
      .optional(),
    plugins: z.array(z.string().max(200)).max(1000).optional(),
  })
  .strict();
export type SnapshotSelection = z.infer<typeof snapshotSelectionSchema>;

// How one part of a restore or clone went
export interface SnapshotSectionResult {
  section: SnapshotSection;
  status: "done" | "warning" | "offline" | "failed";
  messages: string[];
}

export const SNAPSHOT_TRIGGERS = ["manual", "auto"] as const;
export type SnapshotTrigger = (typeof SNAPSHOT_TRIGGERS)[number];

export const SNAPSHOT_DATA_VERSION = 1;
// Automatic snapshots kept per server; older ones are pruned
export const MAX_AUTO_SNAPSHOTS = 25;
// An automatic snapshot is skipped when the previous one is younger than this
export const AUTO_SNAPSHOT_COOLDOWN_MS = 60_000;

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type SnapshotScalar = z.infer<typeof scalar>;

const snapshotMapSchema = z.object({
  file: z.string(),
  uid: z.string(),
  name: z.string(),
});
export type SnapshotMap = z.infer<typeof snapshotMapSchema>;

const snapshotPluginSchema = z.object({
  pluginId: z.string(),
  slug: z.string(),
  enabled: z.boolean(),
  version: z.string().nullable(),
  config: z.record(z.string(), z.unknown()).nullable(),
});
export type SnapshotPlugin = z.infer<typeof snapshotPluginSchema>;

export const snapshotDataSchema = z.object({
  version: z.literal(SNAPSHOT_DATA_VERSION),
  // Server options in the settings form's units, without passwords
  server: z.record(z.string(), scalar),
  game: z.object({
    script: z.string(),
    settings: z.record(z.string(), scalar),
  }),
  maps: z.array(snapshotMapSchema),
  plugins: z.array(snapshotPluginSchema),
});
export type ServerSnapshotData = z.infer<typeof snapshotDataSchema>;

export const snapshotSectionsSchema = z
  .array(z.enum(SNAPSHOT_SECTIONS))
  .min(1, "Choose at least one section")
  .transform((sections) => [...new Set(sections)]);

export interface SnapshotValueChange {
  key: string;
  before: unknown;
  after: unknown;
}

export interface SnapshotPluginChange {
  pluginId: string;
  slug: string;
  kind: "added" | "removed" | "changed";
  changes: SnapshotValueChange[];
}

export interface SnapshotDiff {
  server: SnapshotValueChange[];
  game: SnapshotValueChange[];
  maps: {
    added: SnapshotMap[];
    removed: SnapshotMap[];
    // Same file name, another map: holds the `after` version
    changed: SnapshotMap[];
    reordered: boolean;
  };
  plugins: SnapshotPluginChange[];
}

function same(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}

// JSON with sorted object keys, so key order never counts as a change
function stableJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, (v as Record<string, unknown>)[k]]),
        )
      : v,
  );
}

function diffRecords(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  prefix = "",
): SnapshotValueChange[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys
    .filter((key) => !same(before[key], after[key]))
    .map((key) => ({
      key: prefix + key,
      before: before[key] ?? null,
      after: after[key] ?? null,
    }));
}

// What changes when going from `before` to `after`
export function diffSnapshots(
  before: ServerSnapshotData,
  after: ServerSnapshotData,
): SnapshotDiff {
  const game: SnapshotValueChange[] = [];
  if (before.game.script !== after.game.script) {
    game.push({
      key: "script",
      before: before.game.script,
      after: after.game.script,
    });
  }
  game.push(...diffRecords(before.game.settings, after.game.settings));

  const beforeFiles = new Set(before.maps.map((map) => map.file));
  const beforeUid = new Map(before.maps.map((map) => [map.file, map.uid]));
  const afterFiles = new Set(after.maps.map((map) => map.file));
  const keptBefore = before.maps
    .map((map) => map.file)
    .filter((file) => afterFiles.has(file));
  const keptAfter = after.maps
    .map((map) => map.file)
    .filter((file) => beforeFiles.has(file));

  const beforePlugins = new Map(before.plugins.map((p) => [p.pluginId, p]));
  const afterPlugins = new Map(after.plugins.map((p) => [p.pluginId, p]));
  const plugins: SnapshotPluginChange[] = [];
  for (const old of before.plugins) {
    const next = afterPlugins.get(old.pluginId);
    if (!next) {
      plugins.push({
        pluginId: old.pluginId,
        slug: old.slug,
        kind: "removed",
        changes: [],
      });
      continue;
    }
    const changes = diffRecords(
      { enabled: old.enabled, version: old.version },
      { enabled: next.enabled, version: next.version },
    );
    changes.push(
      ...diffRecords(old.config ?? {}, next.config ?? {}, "config."),
    );
    if (changes.length > 0) {
      plugins.push({
        pluginId: old.pluginId,
        slug: next.slug,
        kind: "changed",
        changes,
      });
    }
  }
  for (const added of after.plugins) {
    if (!beforePlugins.has(added.pluginId)) {
      plugins.push({
        pluginId: added.pluginId,
        slug: added.slug,
        kind: "added",
        changes: [],
      });
    }
  }

  return {
    server: diffRecords(before.server, after.server),
    game,
    maps: {
      added: after.maps.filter((map) => !beforeFiles.has(map.file)),
      removed: before.maps.filter((map) => !afterFiles.has(map.file)),
      changed: after.maps.filter(
        (map) => beforeUid.has(map.file) && beforeUid.get(map.file) !== map.uid,
      ),
      reordered: keptBefore.some((file, i) => file !== keptAfter[i]),
    },
    plugins,
  };
}

export function isEmptySnapshotDiff(diff: SnapshotDiff): boolean {
  return (
    diff.server.length === 0 &&
    diff.game.length === 0 &&
    diff.maps.added.length === 0 &&
    diff.maps.removed.length === 0 &&
    diff.maps.changed.length === 0 &&
    !diff.maps.reordered &&
    diff.plugins.length === 0
  );
}
