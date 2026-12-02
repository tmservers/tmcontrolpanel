"use client";
import * as clients from "@/actions/gbx/clients";
import * as cluster from "@/actions/gbx/cluster";
import ConfirmModal from "@/components/modals/confirm-modal";
import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Hint, IconButton } from "@/components/ui/hint";
import { Skeleton } from "@/components/ui/skeleton";
import { getClusterOverview } from "@/lib/api-client/cluster";
import { unwrap } from "@/lib/api-client/query";
import { formatDuration } from "@/lib/utils";
import type { ServerResponse } from "@/types/responses";
import { IconRefresh, IconServer2 } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { toast } from "sonner";

type Overview = Awaited<ReturnType<typeof getClusterOverview>>["data"];
type Row = Overview["servers"][number];

type Confirmation = {
  title: string;
  description: string;
  action: () => Promise<ServerResponse<void>>;
};

// Changing page state for the row menus; columns stay stable so open menus survive refetches
const ClusterActions = createContext<{
  canManage: boolean;
  pending: boolean;
  mode: Overview["mode"];
  workers: Overview["workers"];
  run: (action: () => Promise<ServerResponse<void>>) => Promise<void>;
  confirm: (confirmation: Confirmation) => void;
} | null>(null);

function ServerActions({ server: s }: { server: Row }) {
  const context = useContext(ClusterActions);
  if (!context) return null;
  const { canManage, pending, mode, workers, run, confirm } = context;
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Server actions"
            delay={600}
            className="h-8 w-8 p-0"
            disabled={!canManage || pending}
            disabledReason={
              !canManage
                ? "You do not have permission to manage the cluster"
                : "Another cluster action is running"
            }
          >
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {s.status && (
            <>
              {!s.status.isConnected && (
                <DropdownMenuItem
                  onSelect={() =>
                    void run(() =>
                      s.status?.isReconnecting
                        ? clients.stopReconnect(s.id)
                        : clients.triggerReconnect(s.id),
                    )
                  }
                >
                  {s.status.isReconnecting
                    ? "Stop reconnecting"
                    : "Trigger reconnect"}
                </DropdownMenuItem>
              )}
              {s.status.isConnected && (
                <>
                  <DropdownMenuItem
                    onSelect={() =>
                      void run(() => clients.disconnectClient(s.id))
                    }
                  >
                    Disconnect
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}
          {mode === "cluster" && (
            <>
              {s.owner && workers.some((w) => w.id !== s.owner) && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {workers
                      .filter((w) => w.id !== s.owner)
                      .map((w) => (
                        <DropdownMenuItem
                          key={w.id}
                          onSelect={() =>
                            void run(() => cluster.moveServer(s.id, w.id))
                          }
                        >
                          {w.id}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {!s.owner && !s.held && (
                <>
                  <DropdownMenuItem
                    onSelect={() => void run(() => cluster.claimServer(s.id))}
                  >
                    Claim automatically
                  </DropdownMenuItem>
                  {workers.length > 0 && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        Claim on worker
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {workers.map((w) => (
                          <DropdownMenuItem
                            key={w.id}
                            onSelect={() =>
                              void run(() => cluster.claimServer(s.id, w.id))
                            }
                          >
                            {w.id}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                </>
              )}
              {s.held ? (
                <DropdownMenuItem
                  onSelect={() => void run(() => cluster.unholdServer(s.id))}
                >
                  Release hold
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onSelect={() =>
                    confirm({
                      title: "Hold server",
                      description:
                        "The controller disconnects and nobody reconnects until the hold is released.",
                      action: () => cluster.holdServer(s.id),
                    })
                  }
                >
                  Hold
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Name" },
  {
    id: "status",
    header: "Status",
    cell: ({ row: { original: s } }) => (
      <Hint
        label={
          s.held
            ? "On hold: no worker connects until the hold is released"
            : !s.status
              ? "No worker currently runs this server's connection"
              : s.status.isConnected
                ? "A worker is connected to this server"
                : s.status.isReconnecting
                  ? "The worker is retrying the connection"
                  : "A worker holds this server but is not connected"
        }
      >
        <Badge variant="outline">
          {s.held
            ? "Held"
            : !s.status
              ? "Not running"
              : s.status.isConnected
                ? "Connected"
                : s.status.isReconnecting
                  ? `Reconnecting in ${Math.max(0, Math.ceil(((s.status.reconnectingAt ?? Date.now()) - Date.now()) / 1000))}s`
                  : "Disconnected"}
        </Badge>
      </Hint>
    ),
  },
  {
    accessorKey: "owner",
    header: "Owner worker",
    cell: ({ row }) => row.original.owner ?? "—",
  },
  {
    id: "lease",
    header: "Lease time left",
    cell: ({ row }) =>
      row.original.leaseTtlMs === null
        ? "—"
        : `${Math.max(0, Math.ceil(row.original.leaseTtlMs / 1000))}s`,
  },
  {
    id: "actions",
    cell: ({ row }) => <ServerActions server={row.original} />,
  },
];

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="font-heading text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function WorkerStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

export default function AdminClusterPage({
  canManage,
}: {
  canManage: boolean;
}) {
  const query = useQuery({
    queryKey: ["admin", "cluster"],
    queryFn: ({ signal }) => unwrap(getClusterOverview(signal)),
    refetchInterval: 3000,
  });
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  async function run(action: () => Promise<ServerResponse<void>>) {
    if (pending) return;
    setPending(true);
    try {
      const result = await action();
      if (result.error) throw new Error(result.error);
      toast.success("Cluster updated");
      setConfirmation(null);
      await query.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    } finally {
      setPending(false);
    }
  }
  const data = query.data;
  if (!data) {
    if (query.error) {
      return (
        <p role="alert" className="text-sm text-destructive">
          {query.error.message}
        </p>
      );
    }
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Loading cluster</span>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  const workers = data.workers;
  const serverNames = new Map(data.servers.map((s) => [s.id, s.name]));
  return (
    <div className="flex flex-col gap-8">
      {query.error && (
        <p role="alert" className="text-sm text-destructive">
          {query.error.message}
        </p>
      )}
      {data.mode === "single" ? (
        <p className="text-sm text-muted-foreground">
          Cluster controls require GBX_WORKERS of 1 or more.
        </p>
      ) : (
        <section className="flex flex-col gap-4">
          <SectionHeading
            title="Workers"
            description="GBX worker processes grouped by the node they run on. Each card lists the servers whose connection that worker holds."
          />
          {Array.from(new Set(workers.map((w) => w.nodeId))).map((node) => {
            const nodeWorkers = workers.filter((w) => w.nodeId === node);
            return (
              <div key={node} className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <IconServer2 className="size-4 text-muted-foreground" />
                  <span className="font-medium">{node}</span>
                  <span className="text-muted-foreground">
                    {nodeWorkers.length}{" "}
                    {nodeWorkers.length === 1 ? "worker" : "workers"}
                  </span>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {nodeWorkers.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-sm font-medium">
                          {w.id}
                        </span>
                        <Hint
                          label={
                            !canManage
                              ? "You do not have permission to manage the cluster"
                              : pending
                                ? "Another cluster action is running"
                                : undefined
                          }
                          wrap
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canManage || pending}
                            onClick={() =>
                              setConfirmation({
                                title: "Restart worker",
                                description:
                                  "Gracefully restart this worker process. Its servers will reconnect.",
                                action: () => cluster.restartWorker(w.id),
                              })
                            }
                          >
                            <IconRefresh />
                            Restart
                          </Button>
                        </Hint>
                      </div>
                      <dl className="grid grid-cols-3 gap-2">
                        <WorkerStat label="PID" value={w.pid ?? "—"} />
                        <WorkerStat
                          label="Uptime"
                          value={
                            w.startedAt === null
                              ? "—"
                              : formatDuration(Date.now() - w.startedAt)
                          }
                        />
                        <WorkerStat label="Servers" value={w.servers.length} />
                      </dl>
                      {w.servers.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {w.servers.map((id) => (
                            <Hint key={id} label="Server held by this worker">
                              <Badge variant="secondary">
                                {serverNames.get(id) ?? id}
                              </Badge>
                            </Hint>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No servers on this worker.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}
      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Servers"
          description="Which worker holds each server's connection and how long its lease has left. Use the row menu to move, claim or hold a server."
        />
        <ClusterActions.Provider
          value={{
            canManage,
            pending,
            mode: data.mode,
            workers,
            run,
            confirm: setConfirmation,
          }}
        >
          <DataTable
            columns={columns}
            // The service lists servers in Redis scan order
            data={[...data.servers].sort((a, b) =>
              a.name.localeCompare(b.name),
            )}
            getRowId={(row) => row.id}
            filter
          />
        </ClusterActions.Provider>
      </section>
      {confirmation && (
        <ConfirmModal
          isOpen={!pending}
          onClose={() => {
            if (!pending) setConfirmation(null);
          }}
          onConfirm={() => void run(confirmation.action)}
          title={confirmation.title}
          description={confirmation.description}
          confirmText="Confirm"
          cancelText="Cancel"
        />
      )}
    </div>
  );
}
