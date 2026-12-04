import { parseTmTags } from "@/lib/tmtags";
import { cn, formatTime } from "@/lib/utils";
import type { PublicLeaderboardRow } from "@tmcontrolpanel/shared";

export function TmName({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      className={cn("truncate", className)}
      dangerouslySetInnerHTML={{ __html: parseTmTags(text) }}
    />
  );
}

export function OnlineDot({ online }: { online: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full",
        online ? "bg-green-500" : "bg-red-500",
      )}
    />
  );
}

export function playerCountLabel(count: number, max: number | null) {
  return max ? `${count} / ${max}` : `${count}`;
}

// -1 means no time
export function rowScore(kind: "time" | "points", row: PublicLeaderboardRow) {
  if (kind === "points") return `${row.points}`;
  return row.bestTime > 0 ? formatTime(row.bestTime) : "-";
}
