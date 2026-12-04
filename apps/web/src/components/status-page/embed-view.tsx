"use client";

import {
  OnlineDot,
  playerCountLabel,
  rowScore,
  TmName,
} from "@/components/status-page/parts";
import { usePublicStatus } from "@/hooks/use-public-status";
import type { PublicStatus } from "@tmcontrolpanel/shared";

export function EmbedView({
  slug,
  initialData,
}: {
  slug: string;
  initialData: PublicStatus;
}) {
  const { data: status = initialData } = usePublicStatus(slug, initialData);
  const { leaderboard } = status;
  const rows = leaderboard?.rows.slice(0, 5) ?? [];

  return (
    <a
      href={`/status/${slug}`}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-screen flex-col gap-2 border bg-card p-3 text-card-foreground"
    >
      <div className="flex items-center gap-2">
        <OnlineDot online={status.online} />
        <TmName text={status.name} className="font-semibold" />
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          {status.online
            ? `${playerCountLabel(status.playerCount, status.maxPlayers)} players`
            : "Offline"}
        </span>
      </div>
      {status.online && status.map && (
        <div className="flex min-w-0 text-sm text-muted-foreground">
          <TmName text={status.map.name} />
        </div>
      )}
      {status.online && rows.length > 0 && (
        <ol className="flex flex-col gap-0.5 text-sm">
          {rows.map((row, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-5 text-muted-foreground">{row.rank}</span>
              <TmName text={row.name} className="min-w-0 flex-1" />
              <span className="font-mono text-xs">
                {rowScore(leaderboard!.kind, row)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </a>
  );
}
