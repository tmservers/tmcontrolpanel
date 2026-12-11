"use client";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useServerControllerLogs } from "@/hooks/use-server-controller";
import { cn, getErrorMessage } from "@/lib/utils";
import { IconRefresh } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";

const LINE_OPTIONS = [100, 300, 1000];

export default function ControllerLogs({ serverId }: { serverId: string }) {
  const [lines, setLines] = useState(300);
  const logs = useServerControllerLogs(serverId, lines, true);
  const output = useRef<HTMLPreElement>(null);

  // The newest lines are at the bottom
  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight });
  }, [logs.data]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Select
          value={String(lines)}
          onValueChange={(value) => setLines(Number(value))}
        >
          <SelectTrigger size="sm" className="w-40" aria-label="Log lines">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-9999">
            {LINE_OPTIONS.map((value) => (
              <SelectItem key={value} value={String(value)}>
                Last {value} lines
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
      <pre
        ref={output}
        aria-label="Controller logs"
        tabIndex={0}
        className="max-h-[55vh] min-w-0 overflow-auto rounded-md border bg-muted/30 p-3 text-xs wrap-break-word whitespace-pre-wrap"
      >
        {logs.data || (logs.isFetching ? "Loading logs..." : "No log output.")}
      </pre>
    </div>
  );
}
