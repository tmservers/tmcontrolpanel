"use client";

import { TmText } from "@/components/tm-text";
import {
  isEmptySnapshotDiff,
  type SnapshotDiff,
  type SnapshotMap,
  type SnapshotValueChange,
} from "@tmcontrolpanel/shared";

function Value({ value }: { value: unknown }) {
  const text =
    typeof value === "string" ? value : (JSON.stringify(value) ?? "null");
  return (
    <code className="rounded bg-muted px-1 py-0.5 text-xs break-all">
      {typeof value === "string" ? `"${text}"` : text}
    </code>
  );
}

function Changes({ changes }: { changes: SnapshotValueChange[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {changes.map((change) => (
        <li key={change.key} className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{change.key}</span>
          <Value value={change.before} />
          <span aria-hidden>→</span>
          <Value value={change.after} />
        </li>
      ))}
    </ul>
  );
}

function MapList({
  title,
  maps,
  tone,
}: {
  title: string;
  maps: SnapshotMap[];
  tone: string;
}) {
  if (maps.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className={`text-sm font-medium ${tone}`}>
        {title} ({maps.length})
      </span>
      <ul className="list-disc pl-6">
        {maps.map((map) => (
          <li key={map.file}>
            <TmText text={map.name} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function SnapshotDiffView({ diff }: { diff: SnapshotDiff }) {
  if (isEmptySnapshotDiff(diff)) {
    return <p className="text-sm text-muted-foreground">No differences</p>;
  }

  const { maps } = diff;
  const mapsChanged =
    maps.added.length > 0 || maps.removed.length > 0 || maps.reordered;

  return (
    <div className="flex flex-col gap-4 text-sm">
      {diff.server.length > 0 && (
        <Section title="Server settings">
          <Changes changes={diff.server} />
        </Section>
      )}
      {diff.game.length > 0 && (
        <Section title="Game">
          <Changes changes={diff.game} />
        </Section>
      )}
      {mapsChanged && (
        <Section title="Maps">
          <MapList title="Added" maps={maps.added} tone="text-green-600" />
          <MapList title="Removed" maps={maps.removed} tone="text-red-600" />
          {maps.reordered && (
            <p className="text-muted-foreground">The map order changed.</p>
          )}
        </Section>
      )}
      {diff.plugins.length > 0 && (
        <Section title="Plugins">
          <ul className="flex flex-col gap-3">
            {diff.plugins.map((plugin) => (
              <li key={plugin.pluginId} className="flex flex-col gap-1">
                <span>
                  <span className="font-medium">{plugin.slug}</span>{" "}
                  <span className="text-muted-foreground">{plugin.kind}</span>
                </span>
                {plugin.changes.length > 0 && (
                  <div className="pl-4">
                    <Changes changes={plugin.changes} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
