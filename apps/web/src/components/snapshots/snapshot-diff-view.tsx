"use client";

import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  isEmptySnapshotDiff,
  type SnapshotDiff,
  type SnapshotMap,
  type SnapshotPluginChange,
  type SnapshotValueChange,
} from "@tmcontrolpanel/shared";

export function Value({ value }: { value: unknown }) {
  if (value === undefined) {
    return <span className="text-xs text-muted-foreground">Not set</span>;
  }
  const text =
    typeof value === "string" ? value : (JSON.stringify(value) ?? "null");
  return (
    <code className="rounded bg-muted px-1 py-0.5 text-xs break-all">
      {typeof value === "string" ? `"${text}"` : text}
    </code>
  );
}

export function Changes({
  changes,
  fromLabel = "From",
  toLabel = "To",
}: {
  changes: SnapshotValueChange[];
  fromLabel?: string;
  toLabel?: string;
}) {
  return (
    <div className="overflow-hidden rounded-md border">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/3">Setting</TableHead>
            <TableHead>{fromLabel}</TableHead>
            <TableHead>{toLabel}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {changes.map((change) => (
            <TableRow key={change.key}>
              <TableCell className="font-medium break-all whitespace-normal">
                {change.key}
              </TableCell>
              <TableCell className="whitespace-normal">
                <Value value={change.before} />
              </TableCell>
              <TableCell className="whitespace-normal">
                <Value value={change.after} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function MapList({
  title,
  maps,
  tone,
}: {
  title: string;
  maps: SnapshotMap[];
  tone: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-md border p-3">
      <span className={cn("text-sm font-medium", tone)}>
        {title} ({maps.length})
      </span>
      {maps.length === 0 ? (
        <span className="text-muted-foreground">None</span>
      ) : (
        <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {maps.map((map) => (
            <li key={map.file} className="truncate">
              <TmText text={map.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const KIND_LABELS: Record<SnapshotPluginChange["kind"], string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
};

const KIND_TONES: Record<SnapshotPluginChange["kind"], string> = {
  added: "border-green-600/40 text-green-600",
  removed: "border-red-600/40 text-red-600",
  changed: "",
};

function Empty() {
  return (
    <p className="py-6 text-center text-muted-foreground">No differences</p>
  );
}

function counts(diff: SnapshotDiff) {
  const { maps } = diff;
  return {
    server: diff.server.length,
    game: diff.game.length,
    maps:
      maps.added.length +
      maps.removed.length +
      maps.changed.length +
      (maps.reordered ? 1 : 0),
    plugins: diff.plugins.length,
  };
}

export function SnapshotDiffView({
  diff,
  fromLabel = "From",
  toLabel = "To",
}: {
  diff: SnapshotDiff;
  fromLabel?: string;
  toLabel?: string;
}) {
  if (isEmptySnapshotDiff(diff)) {
    return (
      <p className="rounded-md border py-6 text-center text-sm text-muted-foreground">
        Both versions are identical.
      </p>
    );
  }

  const count = counts(diff);
  const tabs = [
    { value: "server", label: "Server", count: count.server },
    { value: "game", label: "Mode", count: count.game },
    { value: "maps", label: "Maps", count: count.maps },
    { value: "plugins", label: "Plugins", count: count.plugins },
  ] as const;
  const first = tabs.find((tab) => tab.count > 0)?.value ?? "server";
  const { maps } = diff;

  return (
    <Tabs defaultValue={first} className="min-w-0 gap-3 text-sm">
      <TabsList className="w-full">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
            <Badge
              variant={tab.count > 0 ? "default" : "secondary"}
              className="h-5 min-w-5 px-1 tabular-nums"
            >
              {tab.count}
            </Badge>
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="server">
        {diff.server.length > 0 ? (
          <Changes
            changes={diff.server}
            fromLabel={fromLabel}
            toLabel={toLabel}
          />
        ) : (
          <Empty />
        )}
      </TabsContent>

      <TabsContent value="game">
        {diff.game.length > 0 ? (
          <Changes
            changes={diff.game}
            fromLabel={fromLabel}
            toLabel={toLabel}
          />
        ) : (
          <Empty />
        )}
      </TabsContent>

      <TabsContent value="maps" className="flex flex-col gap-3">
        {count.maps > 0 ? (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              <MapList title="Added" maps={maps.added} tone="text-green-600" />
              <MapList
                title="Removed"
                maps={maps.removed}
                tone="text-red-600"
              />
            </div>
            {maps.changed.length > 0 && (
              <MapList
                title="Same file, different map"
                maps={maps.changed}
                tone="text-amber-600"
              />
            )}
            {maps.reordered && (
              <p className="text-muted-foreground">
                The order of the maps both versions share changed.
              </p>
            )}
          </>
        ) : (
          <Empty />
        )}
      </TabsContent>

      <TabsContent value="plugins" className="flex flex-col gap-3">
        {diff.plugins.length > 0 ? (
          diff.plugins.map((plugin) => (
            <div key={plugin.pluginId} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium">{plugin.slug}</span>
                <Badge variant="outline" className={KIND_TONES[plugin.kind]}>
                  {KIND_LABELS[plugin.kind]}
                </Badge>
              </div>
              {plugin.changes.length > 0 && (
                <Changes
                  changes={plugin.changes}
                  fromLabel={fromLabel}
                  toLabel={toLabel}
                />
              )}
            </div>
          ))
        ) : (
          <Empty />
        )}
      </TabsContent>
    </Tabs>
  );
}
