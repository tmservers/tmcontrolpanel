"use client";

import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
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
import { IconArrowsLeftRight } from "@tabler/icons-react";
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
  const name = (id: string) =>
    id === CURRENT
      ? "Current"
      : (snapshots.data?.find((snapshot) => snapshot.id === id)?.name ??
        "Snapshot");

  return (
    <ModalContent className="w-full sm:max-w-[min(48rem,calc(100%-1rem))]">
      <DialogHeader className="pr-6">
        <DialogTitle>Compare snapshots</DialogTitle>
        <DialogDescription>
          Shows what changes when going from the first version to the second.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <SnapshotSelect
          id="compare-from"
          label="From"
          value={from}
          onChange={setFrom}
          snapshots={snapshots.data ?? []}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Swap From and To"
          className="self-center sm:self-auto"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          <IconArrowsLeftRight />
        </Button>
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
        <SnapshotDiffView
          diff={diff.data.diff}
          fromLabel={name(from)}
          toLabel={name(to)}
        />
      )}
    </ModalContent>
  );
}
