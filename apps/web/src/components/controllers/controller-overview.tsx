"use client";

import {
  controllerPowerAction,
  removeServerController,
  unlinkServerController,
  updateServerController,
} from "@/actions/controllers";
import ConfirmModal from "@/components/modals/confirm-modal";
import Modal from "@/components/modals/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ControllerPluginsForm from "@/forms/controllers/controller-plugins-form";
import ControllerSettingsForm from "@/forms/controllers/controller-settings-form";
import {
  useServerControllerPlugins,
  useServerControllerSettings,
  useServerControllerStatus,
} from "@/hooks/use-server-controller";
import { queryKeys } from "@/lib/api-client/query";
import {
  CONTROLLERS,
  type ControllerLink,
  type ControllerMachine,
  type ControllerState,
  type ControllerStatus,
  type ServerControllerInfo,
} from "@/lib/controllers/definitions";
import { cn, generatePath, getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import {
  IconAlertTriangle,
  IconDots,
  IconLoader2,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconUpload,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import ControllerLogs from "./controller-logs";
import InstallControllerModal from "./install-controller-modal";

type Operation = "start" | "stop" | "restart" | "update" | "remove" | "unlink";

const PENDING_TEXT: Record<Operation, string> = {
  start: "Starting the controller...",
  stop: "Stopping the controller...",
  restart: "Restarting the controller...",
  update:
    "Updating the controller. This can take a few minutes while the image downloads.",
  remove: "Removing the controller...",
  unlink: "Unlinking the controller...",
};

const CONFIRMS: Partial<
  Record<Operation, { title: string; description: string; confirm: string }>
> = {
  stop: {
    title: "Stop controller",
    description:
      "The server keeps running, but players lose the controller's commands and widgets until you start it again.",
    confirm: "Stop",
  },
  restart: {
    title: "Restart controller",
    description:
      "The controller is unavailable for a short while as it restarts.",
    confirm: "Restart",
  },
  update: {
    title: "Update controller",
    description:
      "This pulls the latest version and restarts the controller. It can take a few minutes.",
    confirm: "Update",
  },
  remove: {
    title: "Remove controller",
    description:
      "The controller is removed from the machine and unlinked. Its data is kept.",
    confirm: "Remove",
  },
  unlink: {
    title: "Unlink controller",
    description:
      "The controller keeps running. The panel just stops managing it.",
    confirm: "Unlink",
  },
};

const STATE_BADGES: Record<
  ControllerState,
  { label: string; className: string }
> = {
  running: {
    label: "Running",
    className:
      "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400",
  },
  starting: {
    label: "Starting",
    className:
      "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400",
  },
  stopped: { label: "Stopped", className: "bg-muted text-muted-foreground" },
  crashed: {
    label: "Crashed",
    className: "bg-destructive/10 text-destructive dark:bg-destructive/20",
  },
  missing: {
    label: "Missing",
    className: "bg-destructive/10 text-destructive dark:bg-destructive/20",
  },
};

const formatTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : null;

export default function ControllerOverview({
  serverId,
  info,
  link,
}: {
  serverId: string;
  info: ServerControllerInfo;
  link: ControllerLink;
}) {
  const queryClient = useQueryClient();
  const status = useServerControllerStatus(serverId, true);
  const [isPending, startTransition] = useTransition();
  const [operation, setOperation] = useState<Operation>();
  const [confirm, setConfirm] = useState<Operation | null>(null);
  const [isSwitchOpen, setIsSwitchOpen] = useState(false);
  const [tab, setTab] = useState<string>();

  const data = status.data;
  const caps = data?.capabilities;
  const meta = CONTROLLERS[link.type];
  // Containers of stacks the panel sets up are named stack-N-*
  const serverNumber = /^stack-(\d+)-/.exec(link.container)?.[1];
  const canManage = !!caps?.manage && link.canManage;
  const missing = data?.state === "missing";

  const tabs = [
    ...(caps?.settings && !missing ? ["settings"] : []),
    ...(caps?.plugins && !missing ? ["plugins"] : []),
    ...(data && !missing ? ["logs"] : []),
  ];
  const activeTab = tab && tabs.includes(tab) ? tab : tabs[0];

  const run = (op: Operation, failed: string, task: () => Promise<string>) => {
    setOperation(op);
    startTransition(async () => {
      try {
        toast.success(await task());
      } catch (error) {
        toast.error(failed, { description: getErrorMessage(error) });
      } finally {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.serverController.all(serverId),
        });
      }
    });
  };

  const check = async (result: Promise<{ error?: string | null }>) => {
    const { error } = await result;
    if (error) throw new Error(error);
  };

  const perform = (op: Operation) => {
    switch (op) {
      case "start":
      case "stop":
      case "restart":
        return run(op, `Failed to ${op} the controller`, async () => {
          await check(controllerPowerAction(serverId, op));
          return op === "stop" ? "Controller stopped" : `Controller ${op}ed`;
        });
      case "update":
        return run(op, "Failed to update the controller", async () => {
          const { data: versions, error } =
            await updateServerController(serverId);
          if (error) throw new Error(error);
          const from = versions?.from ?? "unknown";
          const to = versions?.to ?? "unknown";
          if (versions?.from && versions.from === versions.to)
            return `Controller is already up to date (${to})`;
          return `Controller updated from ${from} to ${to}`;
        });
      case "remove":
        return run(op, "Failed to remove the controller", async () => {
          await check(removeServerController(serverId));
          return "Controller removed";
        });
      case "unlink":
        return run(op, "Failed to unlink the controller", async () => {
          await check(unlinkServerController(serverId));
          return "Controller unlinked";
        });
    }
  };

  const spinner = (op: Operation, idle: React.ReactNode) =>
    isPending && operation === op ? (
      <IconLoader2 className="animate-spin" />
    ) : (
      idle
    );

  const confirmCopy = confirm ? CONFIRMS[confirm] : undefined;
  const canStart = data?.state === "stopped" || data?.state === "crashed";
  const canStop = data?.state === "running" || data?.state === "starting";

  return (
    <div className="flex flex-col gap-4">
      {info.panelPlugins.length > 0 && (
        <div
          role="note"
          className="flex gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <IconAlertTriangle
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          <p>
            These panel plugins run on the same server:{" "}
            <strong className="break-words">
              {info.panelPlugins.join(", ")}
            </strong>
            . Both the plugin and {meta.label} may answer the same chat command
            (such as /pause) or show the same widget. Turn one of the two off.{" "}
            <Link
              href={generatePath(routes.servers.plugins, { id: serverId })}
              className="underline"
            >
              Manage plugins
            </Link>
          </p>
        </div>
      )}

      <Card className="gap-4 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{meta.label}</h2>
            {data && <StateBadge state={data.state} />}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="More controller actions"
                disabled={isPending}
              >
                <IconDots />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canManage && (
                <>
                  <DropdownMenuItem
                    disabled={serverNumber === undefined}
                    onSelect={() => setIsSwitchOpen(true)}
                  >
                    Switch or reinstall
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setConfirm("remove")}
                  >
                    Remove controller
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onSelect={() => setConfirm("unlink")}>
                Unlink
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {status.error && !data ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm break-words text-destructive">
              Failed to load the controller status:{" "}
              {getErrorMessage(status.error)}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={status.isFetching}
              onClick={() => status.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : !data ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            <Details status={data} link={link} machine={info.machine} />
            {missing && (
              <p className="text-sm text-muted-foreground">
                The container <code>{link.container}</code> isn&apos;t on the
                machine. If the server was just set up, give it a few minutes.
                Otherwise unlink it from the menu, then link or install a
                controller again.
              </p>
            )}
            {!missing && (
              <div className="flex flex-wrap gap-2">
                {canStart && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isPending}
                    onClick={() => perform("start")}
                  >
                    {spinner("start", <IconPlayerPlay />)}
                    Start
                  </Button>
                )}
                {canStop && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setConfirm("restart")}
                    >
                      {spinner("restart", <IconRefresh />)}
                      Restart
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setConfirm("stop")}
                    >
                      {spinner("stop", <IconPlayerStop />)}
                      Stop
                    </Button>
                  </>
                )}
                {data.capabilities.update && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPending}
                    onClick={() => setConfirm("update")}
                  >
                    {spinner("update", <IconUpload />)}
                    Update
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        {isPending && operation && (
          <p role="status" className="text-sm text-muted-foreground">
            {PENDING_TEXT[operation]}
          </p>
        )}
      </Card>

      {activeTab && (
        <Card className="p-4 sm:p-6">
          <Tabs value={activeTab} onValueChange={setTab}>
            <TabsList className="w-full">
              {tabs.includes("settings") && (
                <TabsTrigger value="settings">Settings</TabsTrigger>
              )}
              {tabs.includes("plugins") && (
                <TabsTrigger value="plugins">{meta.pluginsName}</TabsTrigger>
              )}
              {tabs.includes("logs") && (
                <TabsTrigger value="logs">Logs</TabsTrigger>
              )}
            </TabsList>
            <TabsContent value="settings" className="mt-4">
              <SettingsTab serverId={serverId} willRestart={canStop} />
            </TabsContent>
            <TabsContent value="plugins" className="mt-4">
              <PluginsTab
                serverId={serverId}
                pluginsName={meta.pluginsName}
                willRestart={canStop}
              />
            </TabsContent>
            <TabsContent value="logs" className="mt-4">
              <ControllerLogs serverId={serverId} />
            </TabsContent>
          </Tabs>
        </Card>
      )}

      {serverNumber !== undefined && link.projectId && link.machineId && (
        <Modal
          isOpen={isSwitchOpen}
          setIsOpen={setIsSwitchOpen}
          closeOnBackdropClick={false}
        >
          <InstallControllerModal
            data={{
              serverId,
              projectId: link.projectId,
              machineId: link.machineId,
              serverNumber: Number(serverNumber),
              replacing: true,
            }}
          />
        </Modal>
      )}

      {confirm && confirmCopy && (
        <ConfirmModal
          isOpen
          onClose={() => setConfirm(null)}
          onConfirm={() => perform(confirm)}
          title={confirmCopy.title}
          description={confirmCopy.description}
          confirmText={confirmCopy.confirm}
          cancelText="Cancel"
          variant={confirm === "remove" ? "destructive" : "default"}
        />
      )}
    </div>
  );
}

function StateBadge({ state }: { state: ControllerState }) {
  const badge = STATE_BADGES[state];
  return (
    <Badge variant="secondary" className={cn("h-6 text-xs", badge.className)}>
      {badge.label}
    </Badge>
  );
}

function Details({
  status,
  link,
  machine,
}: {
  status: ControllerStatus;
  link: ControllerLink;
  machine: ControllerMachine | null;
}) {
  const running = status.state === "running" || status.state === "starting";
  const rows: [string, React.ReactNode][] = [
    ["Version", status.version ?? "Unknown"],
    [
      "Container",
      <code key="c" className="break-all">
        {link.container}
      </code>,
    ],
    [
      "Machine",
      link.projectId === null && machine
        ? `${machine.username}@${machine.host}:${machine.sshPort}`
        : link.machineId,
    ],
    ...(link.projectId !== null
      ? [["Project", link.projectName] as [string, React.ReactNode]]
      : []),
    ...(running && status.startedAt
      ? [["Started", formatTime(status.startedAt)] as [string, string]]
      : []),
    ...(!running && status.finishedAt
      ? [["Stopped", formatTime(status.finishedAt)] as [string, string]]
      : []),
    ["Restarts", String(status.restarts)],
    ...(status.state === "crashed" && status.exitCode !== null
      ? [["Exit code", String(status.exitCode)] as [string, string]]
      : []),
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TabError({
  what,
  error,
  onRetry,
}: {
  what: string;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm break-words text-destructive">
        Failed to load {what}: {getErrorMessage(error)}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function SettingsTab({
  serverId,
  willRestart,
}: {
  serverId: string;
  willRestart: boolean;
}) {
  const query = useServerControllerSettings(serverId, true);

  if (query.error && !query.data) {
    return (
      <TabError
        what="settings"
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (!query.data || !query.isFetchedAfterMount) {
    return <Skeleton className="h-64 w-full max-w-xl" />;
  }
  return (
    <ControllerSettingsForm
      serverId={serverId}
      view={query.data}
      willRestart={willRestart}
    />
  );
}

function PluginsTab({
  serverId,
  pluginsName,
  willRestart,
}: {
  serverId: string;
  pluginsName: string;
  willRestart: boolean;
}) {
  const query = useServerControllerPlugins(serverId, true);

  if (query.error && !query.data) {
    return (
      <TabError
        what={pluginsName.toLowerCase()}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (!query.data || !query.isFetchedAfterMount) {
    return <Skeleton className="h-64 w-full" />;
  }
  return (
    <ControllerPluginsForm
      serverId={serverId}
      plugins={query.data}
      pluginsName={pluginsName}
      willRestart={willRestart}
    />
  );
}
