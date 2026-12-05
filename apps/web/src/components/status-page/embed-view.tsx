"use client";

import {
  OnlineDot,
  playerCountLabel,
  rowScore,
  TmName,
} from "@/components/status-page/parts";
import { usePublicStatus } from "@/hooks/use-public-status";
import { formatTime } from "@/lib/utils";
import type { PublicStatus } from "@tmcontrolpanel/shared";

// Same look as the share card: solid behind the text, easing into the map art on the right
const FADE =
  "linear-gradient(to right, var(--card) 0%, var(--card) 45%, color-mix(in oklab, var(--card) 85%, transparent) 62%, color-mix(in oklab, var(--card) 45%, transparent) 82%, color-mix(in oklab, var(--card) 10%, transparent) 100%)";

type Row = { rank: number; name: string; score: string };

// Live leaderboard while times are in, otherwise server records; only public sections are set
function pickRows(status: PublicStatus): { title: string; rows: Row[] } | null {
  const board = status.leaderboard;
  if (status.online && board && board.rows.length > 0) {
    return {
      title: board.isWarmUp ? "Warm-up" : "Live",
      rows: board.rows.slice(0, 3).map((row) => ({
        rank: row.rank,
        name: row.name,
        score: rowScore(board.kind, row),
      })),
    };
  }
  if (status.records) {
    return {
      title: "Server records",
      rows: status.records.slice(0, 3).map((record) => ({
        rank: record.rank,
        name: record.name,
        score: formatTime(record.time),
      })),
    };
  }
  return null;
}

export function EmbedView({
  slug,
  initialData,
}: {
  slug: string;
  initialData: PublicStatus;
}) {
  const { data: status = initialData } = usePublicStatus(slug, initialData);
  const map = status.online ? status.map : null;
  const table = pickRows(status);

  return (
    <a
      href={`/status/${slug}`}
      target="_blank"
      rel="noopener noreferrer"
      className="relative flex min-h-screen flex-col overflow-hidden border bg-card p-4 text-card-foreground"
    >
      {map?.thumbnailUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={map.thumbnailUrl}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/5 object-cover"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ background: FADE }}
          />
        </>
      )}

      <div className="relative flex w-[62%] min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <OnlineDot online={status.online} />
            <TmName
              text={status.name}
              className="min-w-0 text-base font-semibold"
            />
          </div>
          <span className="truncate text-xs text-muted-foreground">
            {status.online
              ? [
                  `${playerCountLabel(status.playerCount, status.maxPlayers)} players`,
                  status.mode,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Offline"}
          </span>
        </div>

        {map && (
          <div className="flex min-w-0 flex-col">
            <TmName text={map.name} className="text-sm" />
            {(map.author || map.authorTime) && (
              <span className="truncate text-xs text-muted-foreground">
                {map.author && (
                  <>
                    by <TmName text={map.author} />
                  </>
                )}
                {map.author && map.authorTime ? " · " : ""}
                {map.authorTime ? `AT ${formatTime(map.authorTime)}` : ""}
              </span>
            )}
          </div>
        )}

        {table && (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[10px] tracking-wider text-muted-foreground uppercase">
              {table.title}
            </span>
            {table.rows.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                No records on this map yet
              </span>
            ) : (
              <ol className="flex flex-col gap-0.5 text-xs">
                {table.rows.map((row, i) => (
                  <li key={i} className="flex min-w-0 items-center gap-2">
                    <span className="w-4 shrink-0 text-muted-foreground tabular-nums">
                      {row.rank}
                    </span>
                    <TmName text={row.name} className="min-w-0 flex-1" />
                    <span className="shrink-0 font-mono tabular-nums">
                      {row.score}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </a>
  );
}
