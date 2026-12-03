"use client";

import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServerSnapshot } from "@/hooks/use-server-snapshots";
import { getErrorMessage } from "@/lib/utils";
import type { ServerSnapshotSummary } from "@/services/database/snapshots";
import type { ServerSnapshotData } from "@tmcontrolpanel/shared";
import { Value } from "./snapshot-diff-view";

const scriptName = (script: string) =>
  script
    .split("/")
    .pop()
    ?.replace(/\.Script\.txt$/, "") || script;

function SettingsTable({ settings }: { settings: Record<string, unknown> }) {
  const entries = Object.entries(settings).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  if (entries.length === 0) {
    return <p className="py-6 text-center text-muted-foreground">None saved</p>;
  }
  return (
    <div className="max-h-[50vh] overflow-y-auto rounded-md border">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/2">Setting</TableHead>
            <TableHead>Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map(([key, value]) => (
            <TableRow key={key}>
              <TableCell className="font-medium break-all whitespace-normal">
                {key}
              </TableCell>
              <TableCell className="whitespace-normal">
                <Value value={value} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Contents({ data }: { data: ServerSnapshotData }) {
  const tabs = [
    {
      value: "server",
      label: "Server",
      count: Object.keys(data.server).length,
    },
    {
      value: "game",
      label: "Mode",
      count: Object.keys(data.game.settings).length,
    },
    { value: "maps", label: "Maps", count: data.maps.length },
    { value: "plugins", label: "Plugins", count: data.plugins.length },
  ];

  return (
    <Tabs defaultValue="server" className="min-w-0 gap-3 text-sm">
      <TabsList className="w-full">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
            <Badge
              variant="secondary"
              className="h-5 min-w-5 px-1 tabular-nums"
            >
              {tab.count}
            </Badge>
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="server">
        <SettingsTable settings={data.server} />
      </TabsContent>

      <TabsContent value="game" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Mode</span>
          <span className="font-medium">{scriptName(data.game.script)}</span>
          <code className="text-xs break-all text-muted-foreground">
            {data.game.script}
          </code>
        </div>
        <SettingsTable settings={data.game.settings} />
      </TabsContent>

      <TabsContent value="maps">
        {data.maps.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No maps</p>
        ) : (
          <ol className="flex max-h-[50vh] flex-col overflow-y-auto rounded-md border">
            {data.maps.map((map, index) => (
              <li
                key={map.file}
                className="flex items-center gap-3 border-b px-3 py-2 last:border-b-0"
              >
                <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  <TmText text={map.name} />
                </span>
                <span className="hidden max-w-[40%] truncate text-xs text-muted-foreground sm:inline">
                  {map.file}
                </span>
              </li>
            ))}
          </ol>
        )}
      </TabsContent>

      <TabsContent value="plugins" className="flex flex-col gap-3">
        {data.plugins.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No plugins</p>
        ) : (
          <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto">
            {data.plugins.map((plugin) => (
              <details
                key={plugin.pluginId}
                className="group rounded-md border px-3 py-2"
              >
                <summary className="flex cursor-pointer list-none items-center gap-2">
                  <span className="font-medium">{plugin.slug}</span>
                  {plugin.version && (
                    <span className="text-xs text-muted-foreground">
                      v{plugin.version}
                    </span>
                  )}
                  <Badge
                    variant={plugin.enabled ? "default" : "secondary"}
                    className="ml-auto"
                  >
                    {plugin.enabled ? "On" : "Off"}
                  </Badge>
                </summary>
                <div className="pt-3">
                  {plugin.config && Object.keys(plugin.config).length > 0 ? (
                    <SettingsTable settings={plugin.config} />
                  ) : (
                    <p className="text-muted-foreground">No settings saved</p>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}

export default function ViewSnapshotModal({
  serverId,
  data: snapshot,
}: DefaultModalProps<ServerSnapshotSummary>) {
  const detail = useServerSnapshot(serverId ?? "", snapshot?.id ?? "");
  if (!snapshot || !serverId) return null;

  return (
    <ModalContent
      aria-describedby="view-snapshot-description"
      className="w-full sm:max-w-[min(48rem,calc(100%-1rem))]"
    >
      <DialogHeader className="pr-6">
        <DialogTitle className="flex flex-wrap items-center gap-2 break-words">
          {snapshot.name}
          <Badge
            variant={snapshot.trigger === "manual" ? "default" : "secondary"}
          >
            {snapshot.trigger === "manual" ? "Manual" : "Automatic"}
          </Badge>
        </DialogTitle>
        <DialogDescription id="view-snapshot-description">
          Taken {snapshot.createdAt.toLocaleString()} by{" "}
          {snapshot.createdBy ?? "System"}
          {snapshot.reason ? ` · ${snapshot.reason}` : ""}. Secret values are
          hidden.
        </DialogDescription>
      </DialogHeader>
      {detail.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : detail.error ? (
        <p role="alert" className="text-sm text-destructive">
          Failed to load the snapshot: {getErrorMessage(detail.error)}
        </p>
      ) : (
        <Contents data={detail.data.data} />
      )}
    </ModalContent>
  );
}
