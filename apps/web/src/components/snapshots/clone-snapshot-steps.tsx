"use client";

import Timeline, { type TimelineItem } from "@/components/steps/timeline";
import { TmText } from "@/components/tm-text";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type {
  ClonePluginPlan,
  SnapshotClonePreview,
} from "@/services/database/snapshots";
import { IconAlertTriangle } from "@tabler/icons-react";
import {
  SNAPSHOT_SECTION_LABELS,
  SNAPSHOT_SECTIONS,
  type SnapshotMap,
  type SnapshotSection,
  type SnapshotSectionResult,
  type SnapshotSelection,
  type SnapshotValueChange,
} from "@tmcontrolpanel/shared";
import type { ReactNode } from "react";
import { Value } from "./snapshot-diff-view";

// Unticked changes, by item id; everything else gets copied
export type Skipped = ReadonlySet<string>;

const SWITCH_LABELS: Record<SnapshotSection, string> = {
  server: "Copy the server settings",
  game: "Copy the mode and its settings",
  maps: "Copy the map list",
  plugins: "Copy the plugins",
};

const DESCRIPTIONS: Record<SnapshotSection, string> = {
  server:
    "Name, comment, votes, player slots and the panel's own server options. Passwords are never copied.",
  game: "The mode script and its settings.",
  maps: "Maps to add and remove, and the order of the list.",
  plugins:
    "Missing plugins are installed, on/off and settings follow the snapshot. Installed plugins keep their version.",
};

// Server settings, mode and maps need a live connection; plugins live in the panel's database
export function isAvailable(
  section: SnapshotSection,
  preview: SnapshotClonePreview,
) {
  return section === "plugins" || preview.target.connected;
}

function scriptName(script: string) {
  return (
    script
      .split("/")
      .pop()
      ?.replace(/\.Script\.txt$/, "") || script
  );
}

function pluralize(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

const modeSettingChanges = (preview: SnapshotClonePreview) =>
  preview.diff?.game.filter((change) => change.key !== "script") ?? [];
const scriptChange = (preview: SnapshotClonePreview) =>
  preview.diff?.game.find((change) => change.key === "script");
const pluginChanges = (preview: SnapshotClonePreview) =>
  preview.plugins.filter((plugin) => plugin.action !== "unchanged");

// Every item a part can change, with the id used in `Skipped`
export function sectionItems(
  section: SnapshotSection,
  preview: SnapshotClonePreview,
): string[] {
  const { diff } = preview;
  if (section === "plugins")
    return pluginChanges(preview).map((p) => `plugin:${p.pluginId}`);
  if (!diff) return [];
  if (section === "server") return diff.server.map((c) => `server:${c.key}`);
  if (section === "game") {
    return [
      ...(scriptChange(preview) ? ["game:script"] : []),
      ...modeSettingChanges(preview).map((c) => `game:${c.key}`),
    ];
  }
  return [
    ...diff.maps.added.map((m) => `add:${m.file}`),
    ...diff.maps.removed.map((m) => `remove:${m.file}`),
    ...diff.maps.changed.map((m) => `replace:${m.file}`),
    ...(diff.maps.reordered ? ["reorder"] : []),
  ];
}

// The changes to send with the clone
export function buildSelection(
  preview: SnapshotClonePreview,
  skipped: Skipped,
): SnapshotSelection {
  const keep = (id: string) => !skipped.has(id);
  const selection: SnapshotSelection = {
    plugins: pluginChanges(preview)
      .filter((p) => keep(`plugin:${p.pluginId}`))
      .map((p) => p.pluginId),
  };
  const { diff } = preview;
  if (!diff) return selection;
  return {
    ...selection,
    server: diff.server.map((c) => c.key).filter((k) => keep(`server:${k}`)),
    game: {
      script: keep("game:script"),
      settings: modeSettingChanges(preview)
        .map((c) => c.key)
        .filter((k) => keep(`game:${k}`)),
    },
    maps: {
      add: diff.maps.added.map((m) => m.file).filter((f) => keep(`add:${f}`)),
      remove: diff.maps.removed
        .map((m) => m.file)
        .filter((f) => keep(`remove:${f}`)),
      replace: diff.maps.changed
        .map((m) => m.file)
        .filter((f) => keep(`replace:${f}`)),
      reorder: keep("reorder"),
    },
  };
}

// One line per part, for the step header and the review step
export function sectionSummary(
  section: SnapshotSection,
  preview: SnapshotClonePreview,
  skipped: Skipped,
): string {
  if (!isAvailable(section, preview)) return "Needs the server to be connected";
  const items = sectionItems(section, preview);
  if (items.length === 0) return "Already the same";
  const chosen = items.filter((id) => !skipped.has(id)).length;
  if (chosen === 0) return "Nothing selected";
  const noun =
    section === "server"
      ? "setting"
      : section === "game"
        ? "change"
        : section === "maps"
          ? "map change"
          : "plugin";
  return chosen === items.length
    ? `${pluralize(items.length, noun)} to copy`
    : `${chosen} of ${pluralize(items.length, noun)} to copy`;
}

function Note({
  tone = "muted",
  children,
}: {
  tone?: "muted" | "warning";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-2 rounded-md border p-3 text-sm",
        tone === "warning"
          ? "border-amber-500/50 bg-amber-500/10"
          : "bg-muted/40 text-muted-foreground",
      )}
    >
      {tone === "warning" && (
        <IconAlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function ItemRow({
  id,
  skipped,
  onToggle,
  disabled,
  children,
}: {
  id: string;
  skipped: Skipped;
  onToggle: (id: string, included: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const inputId = `clone-item-${id}`;
  return (
    <li className="flex items-start gap-2">
      <Checkbox
        id={inputId}
        className="mt-0.5"
        checked={!skipped.has(id)}
        onCheckedChange={(checked) => onToggle(id, checked === true)}
        disabled={disabled}
      />
      <label
        htmlFor={inputId}
        className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1"
      >
        {children}
      </label>
    </li>
  );
}

function Group({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium">
        {title} ({count})
      </span>
      <ul className="flex flex-col gap-1.5">{children}</ul>
    </div>
  );
}

export function SectionStep({
  section,
  preview,
  included,
  onIncludedChange,
  skipped,
  onToggleItem,
  onToggleItems,
  disabled,
}: {
  section: SnapshotSection;
  preview: SnapshotClonePreview;
  included: boolean;
  onIncludedChange: (included: boolean) => void;
  skipped: Skipped;
  onToggleItem: (id: string, included: boolean) => void;
  onToggleItems: (ids: string[], included: boolean) => void;
  disabled?: boolean;
}) {
  const available = isAvailable(section, preview);
  const items = sectionItems(section, preview);
  const id = `clone-include-${section}`;
  const locked = disabled || !included;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={id}>{SWITCH_LABELS[section]}</Label>
          <p className="text-sm text-muted-foreground">
            {DESCRIPTIONS[section]}
          </p>
        </div>
        <Switch
          id={id}
          checked={available && included}
          onCheckedChange={onIncludedChange}
          disabled={disabled || !available}
        />
      </div>

      {!available ? (
        <Note tone="warning">
          {preview.target.name} is not connected, so this part can&apos;t be
          copied right now.
        </Note>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-3 text-sm",
            !included && "opacity-50",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">
              On {preview.target.name}:{" "}
              {sectionSummary(section, preview, skipped)}
            </span>
            {items.length > 1 && (
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={locked}
                  onClick={() => onToggleItems(items, true)}
                >
                  All
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={locked}
                  onClick={() => onToggleItems(items, false)}
                >
                  None
                </Button>
              </div>
            )}
          </div>
          <div className="flex max-h-72 flex-col gap-3 overflow-y-auto pr-1">
            <SectionItems
              section={section}
              preview={preview}
              skipped={skipped}
              onToggle={onToggleItem}
              disabled={locked}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ChangeRows({
  changes,
  prefix,
  skipped,
  onToggle,
  disabled,
}: {
  changes: SnapshotValueChange[];
  prefix: string;
  skipped: Skipped;
  onToggle: (id: string, included: boolean) => void;
  disabled: boolean;
}) {
  return changes.map((change) => (
    <ItemRow
      key={change.key}
      id={`${prefix}:${change.key}`}
      skipped={skipped}
      onToggle={onToggle}
      disabled={disabled}
    >
      <span className="font-medium">{change.key}</span>
      <Value value={change.before} />
      <span aria-hidden>→</span>
      <Value value={change.after} />
    </ItemRow>
  ));
}

function MapRows({
  maps,
  prefix,
  skipped,
  onToggle,
  disabled,
}: {
  maps: SnapshotMap[];
  prefix: string;
  skipped: Skipped;
  onToggle: (id: string, included: boolean) => void;
  disabled: boolean;
}) {
  return maps.map((map) => (
    <ItemRow
      key={map.file}
      id={`${prefix}:${map.file}`}
      skipped={skipped}
      onToggle={onToggle}
      disabled={disabled}
    >
      <TmText text={map.name} />
    </ItemRow>
  ));
}

function SectionItems({
  section,
  preview,
  skipped,
  onToggle,
  disabled,
}: {
  section: SnapshotSection;
  preview: SnapshotClonePreview;
  skipped: Skipped;
  onToggle: (id: string, included: boolean) => void;
  disabled: boolean;
}) {
  const rows = { skipped, onToggle, disabled };
  const { diff } = preview;
  if (section === "plugins") return <PluginItems preview={preview} {...rows} />;
  if (!diff) return null;

  if (section === "server") {
    return (
      <Group title="Settings that change" count={diff.server.length}>
        <ChangeRows changes={diff.server} prefix="server" {...rows} />
      </Group>
    );
  }

  if (section === "game") {
    const script = scriptChange(preview);
    const settings = modeSettingChanges(preview);
    return (
      <>
        {script && (
          <Group title="Mode" count={1}>
            <ItemRow id="game:script" {...rows}>
              <span>
                {scriptName(String(script.before))} →{" "}
                <span className="font-medium">
                  {scriptName(String(script.after))}
                </span>
              </span>
            </ItemRow>
          </Group>
        )}
        {script && !skipped.has("game:script") && (
          <Note tone="warning">
            To start the new mode, {preview.target.name} jumps to the first map
            in its list, which ends the current map for everyone on it. The mode
            settings are applied once the new mode runs.
          </Note>
        )}
        <Group title="Mode settings that change" count={settings.length}>
          <ChangeRows changes={settings} prefix="game" {...rows} />
        </Group>
      </>
    );
  }

  const { added, removed, changed, reordered } = diff.maps;
  return (
    <>
      <Group title="Maps to add" count={added.length}>
        <MapRows maps={added} prefix="add" {...rows} />
      </Group>
      <Group title="Maps to remove" count={removed.length}>
        <MapRows maps={removed} prefix="remove" {...rows} />
      </Group>
      <Group title="Maps to replace" count={changed.length}>
        <MapRows maps={changed} prefix="replace" {...rows} />
      </Group>
      {reordered && (
        <Group title="Order" count={1}>
          <ItemRow id="reorder" {...rows}>
            Put the maps in the snapshot&apos;s order
          </ItemRow>
        </Group>
      )}
      <p className="text-muted-foreground">
        Map files that are missing or hold a different map on{" "}
        {preview.target.name} are copied from the snapshot&apos;s server when
        both servers have a working file manager. Without one, those maps
        can&apos;t be added or replaced.
      </p>
    </>
  );
}

function onOff(enabled: boolean | null) {
  return enabled ? "on" : "off";
}

function pluginDetails(plugin: ClonePluginPlan): string {
  if (plugin.action === "install") {
    return `${plugin.snapshotVersion ?? "unknown version"}, ${onOff(plugin.enabledAfter)}`;
  }
  if (plugin.action === "disable") return "on → off";
  const details: string[] = [];
  if (plugin.enabledBefore !== plugin.enabledAfter) {
    details.push(
      `${onOff(plugin.enabledBefore)} → ${onOff(plugin.enabledAfter)}`,
    );
  }
  if (plugin.changedSettings.length > 0) {
    details.push(`settings: ${plugin.changedSettings.join(", ")}`);
  }
  return details.join(" · ");
}

function PluginItems({
  preview,
  skipped,
  onToggle,
  disabled,
}: {
  preview: SnapshotClonePreview;
  skipped: Skipped;
  onToggle: (id: string, included: boolean) => void;
  disabled: boolean;
}) {
  const groups: [ClonePluginPlan["action"], string][] = [
    ["install", "Install"],
    ["change", "Change"],
    ["disable", "Turn off (not in the snapshot)"],
  ];
  const unchanged = preview.plugins.filter((p) => p.action === "unchanged");

  return (
    <>
      {groups.map(([action, title]) => {
        const plugins = preview.plugins.filter((p) => p.action === action);
        return (
          <Group key={action} title={title} count={plugins.length}>
            {plugins.map((plugin) => (
              <ItemRow
                key={plugin.pluginId}
                id={`plugin:${plugin.pluginId}`}
                skipped={skipped}
                onToggle={onToggle}
                disabled={disabled}
              >
                <span className="font-medium">{plugin.slug}</span>
                <span className="text-muted-foreground">
                  {pluginDetails(plugin)}
                </span>
                {plugin.action === "change" &&
                  plugin.snapshotVersion &&
                  plugin.targetVersion !== plugin.snapshotVersion && (
                    <span className="w-full text-xs text-muted-foreground">
                      Keeps {plugin.targetVersion}; the snapshot has{" "}
                      {plugin.snapshotVersion}
                    </span>
                  )}
              </ItemRow>
            ))}
          </Group>
        );
      })}
      {unchanged.length > 0 && (
        <p className="text-muted-foreground">
          {pluralize(unchanged.length, "plugin")} already match:{" "}
          {unchanged.map((plugin) => plugin.slug).join(", ")}
        </p>
      )}
    </>
  );
}

export function ReviewStep({
  preview,
  sections,
  skipped,
}: {
  preview: SnapshotClonePreview;
  sections: SnapshotSection[];
  skipped: Skipped;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        Copies &quot;{preview.snapshot.name}&quot; to{" "}
        <span className="font-medium">{preview.target.name}</span>:
      </p>
      <ul className="flex flex-col divide-y rounded-md border text-sm">
        {SNAPSHOT_SECTIONS.map((section) => {
          const included = sections.includes(section);
          return (
            <li
              key={section}
              className="flex items-center justify-between gap-4 px-3 py-2"
            >
              <span
                className={cn(
                  "font-medium",
                  !included && "text-muted-foreground",
                )}
              >
                {SNAPSHOT_SECTION_LABELS[section]}
              </span>
              <span className="text-right text-muted-foreground">
                {included
                  ? sectionSummary(section, preview, skipped)
                  : "Not copied"}
              </span>
            </li>
          );
        })}
      </ul>
      <Note>
        {preview.target.name}&apos;s current setup is saved as an automatic
        snapshot first, so you can restore it from its snapshots page.
      </Note>
    </div>
  );
}

const RESULT_STATE: Record<
  SnapshotSectionResult["status"],
  TimelineItem["state"]
> = {
  done: "done",
  warning: "warning",
  offline: "warning",
  failed: "warning",
};

export function ResultStep({
  targetName,
  results,
  sections,
}: {
  targetName: string;
  results: SnapshotSectionResult[];
  sections: SnapshotSection[];
}) {
  const items: TimelineItem[] = SNAPSHOT_SECTIONS.map((section) => {
    const result = results.find((r) => r.section === section);
    if (!sections.includes(section) || !result) {
      return {
        label: SNAPSHOT_SECTION_LABELS[section],
        sub: "Not copied",
        state: "pending",
      };
    }
    return {
      label: SNAPSHOT_SECTION_LABELS[section],
      sub:
        result.messages.join(" ") ||
        (result.status === "done" ? "Copied" : undefined),
      state: RESULT_STATE[result.status],
    };
  });
  const problems = results.some((result) => result.status !== "done");

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {problems
          ? `Copied to ${targetName}, with warnings.`
          : `Everything was copied to ${targetName}.`}
      </p>
      <Timeline items={items} />
    </div>
  );
}
