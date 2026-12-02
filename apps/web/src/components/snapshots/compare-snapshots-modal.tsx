"use client";

import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useServerSnapshotDiff,
  useServerSnapshots,
} from "@/hooks/use-server-snapshots";
import { getErrorMessage } from "@/lib/utils";
import { useState } from "react";
import { SnapshotDiffView } from "./snapshot-diff-view";

const CURRENT = "current";

function SnapshotSelect({
  id,
  label,
  value,
  onChange,
  snapshots,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  snapshots: { id: string; name: string }[];
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CURRENT}>Current configuration</SelectItem>
          {snapshots.map((snapshot) => (
            <SelectItem key={snapshot.id} value={snapshot.id}>
              {snapshot.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function CompareSnapshotsModal({
  serverId,
  data,
}: DefaultModalProps<{ from: string; to: string }>) {
  const [from, setFrom] = useState(data?.from ?? CURRENT);
  const [to, setTo] = useState(data?.to ?? CURRENT);
  const snapshots = useServerSnapshots(serverId ?? "");
  const diff = useServerSnapshotDiff(serverId ?? "", from, to);

  return (
    <ModalContent className="sm:max-w-2xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Compare snapshots</DialogTitle>
        <DialogDescription>
          Shows what changes going from the first to the second.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4 sm:flex-row">
        <SnapshotSelect
          id="compare-from"
          label="From"
          value={from}
          onChange={setFrom}
          snapshots={snapshots.data ?? []}
        />
        <SnapshotSelect
          id="compare-to"
          label="To"
          value={to}
          onChange={setTo}
          snapshots={snapshots.data ?? []}
        />
      </div>
      {from === to ? (
        <p className="text-sm text-muted-foreground">
          Choose two different versions to compare.
        </p>
      ) : diff.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : diff.error ? (
        <span className="text-sm text-destructive">
          Failed to compare: {getErrorMessage(diff.error)}
        </span>
      ) : (
        <SnapshotDiffView diff={diff.data.diff} />
      )}
    </ModalContent>
  );
}
