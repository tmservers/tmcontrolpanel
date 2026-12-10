"use client";

import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCloudStackLogs } from "@/hooks/use-cloud-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import type { CloudStack } from "@/lib/cloud/stacks";
import { cn, getErrorMessage } from "@/lib/utils";
import type { CloudLogTarget } from "@/services/cloud/stacks";
import { IconRefresh } from "@tabler/icons-react";
import { useState } from "react";

const TARGET_LABELS: Record<CloudLogTarget, string> = {
  dedicated: "Dedicated server",
  filemanager: "File manager",
  servercontroller: "Server controller",
};

export default function CloudStackLogsModal({
  data,
}: DefaultModalProps<{
  projectId: string;
  serverId: string;
  stack: CloudStack;
}>) {
  const [target, setTarget] = useState<CloudLogTarget>("dedicated");
  const logs = useCloudStackLogs(
    data?.projectId ?? "",
    data?.serverId ?? "",
    data?.stack.number ?? 0,
    target,
    !!data,
  );
  useQueryErrorToast(logs.error, "Failed to fetch logs");

  if (!data) return null;

  const targets: CloudLogTarget[] = [
    "dedicated",
    "filemanager",
    ...(data.stack.controller ? (["servercontroller"] as const) : []),
  ];

  return (
    <ModalContent className="sm:max-w-[min(56rem,calc(100vw-2rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          Logs for {data.stack.name}
        </DialogTitle>
      </DialogHeader>

      <div className="flex flex-wrap gap-2">
        <Select
          value={target}
          onValueChange={(value) => setTarget(value as CloudLogTarget)}
        >
          <SelectTrigger size="sm" className="w-44" aria-label="Log source">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-9999">
            {targets.map((value) => (
              <SelectItem key={value} value={value}>
                {TARGET_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={logs.isFetching}
          onClick={() => logs.refetch()}
        >
          <IconRefresh className={cn(logs.isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {logs.error && (
        <p role="alert" className="text-sm break-words text-destructive">
          Failed to get logs: {getErrorMessage(logs.error)}
        </p>
      )}

      <pre className="max-h-[55vh] min-w-0 overflow-auto rounded-md border bg-muted/30 p-3 text-xs wrap-break-word whitespace-pre-wrap">
        {logs.data || (logs.isFetching ? "Loading logs..." : "No log output.")}
      </pre>
    </ModalContent>
  );
}
