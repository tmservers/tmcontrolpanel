"use client";

import {
  playerCountLabel,
  rowScore,
  TmName,
} from "@/components/status-page/parts";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { usePublicStatus } from "@/hooks/use-public-status";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { cn, formatTime, formatTimeToAgo } from "@/lib/utils";
import type { PublicStatus } from "@tmcontrolpanel/shared";
import {
  Eye,
  Flag,
  Gamepad2,
  History,
  type LucideIcon,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

// A real border instead of the Card ring, so outlines match the inner dividers
const CARD = "border ring-0";

function Ago({ iso }: { iso: string }) {
  // Relative text differs between server and client render
  return <span suppressHydrationWarning>{formatTimeToAgo(new Date(iso))}</span>;
}

function StatusPill({ online }: { online: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        online
          ? "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400"
          : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
      )}
    >
      <span className="relative flex size-2">
        {online && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />
        )}
        <span
          className={cn(
            "relative inline-flex size-2 rounded-full",
            online ? "bg-green-500" : "bg-red-500",
          )}
        />
      </span>
      {online ? "Online" : "Offline"}
    </span>
  );
}

function Stat({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-card px-5 py-4">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </span>
      <div className="min-w-0 truncate text-lg font-semibold tabular-nums">
        {children}
      </div>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  aside,
  children,
}: {
  icon: LucideIcon;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className={cn(CARD, "gap-0 py-0")}>
      <div className="flex items-center justify-between gap-2 border-b px-5 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </h2>
        {aside}
      </div>
      <div className="p-2">{children}</div>
    </Card>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="px-3 py-6 text-center text-sm text-muted-foreground">{text}</p>
);

const MEDALS = [
  "bg-amber-400/15 text-amber-700 ring-amber-400/40 dark:text-amber-300",
  "bg-zinc-400/15 text-zinc-600 ring-zinc-400/40 dark:text-zinc-200",
  "bg-orange-500/15 text-orange-700 ring-orange-500/40 dark:text-orange-300",
];

function RankRow({
  rank,
  name,
  score,
  meta,
}: {
  rank: number;
  name: string;
  score: string;
  meta?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted/50">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums ring-1",
          MEDALS[rank - 1] ?? "bg-muted text-muted-foreground ring-transparent",
        )}
      >
        {rank}
      </span>
      <TmName text={name} className="min-w-0 flex-1 text-sm" />
      {meta && (
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {meta}
        </span>
      )}
      <span className="font-mono text-sm tabular-nums">{score}</span>
    </li>
  );
}

export function StatusView({
  slug,
  initialData,
}: {
  slug: string;
  initialData: PublicStatus;
}) {
  const { data: status = initialData, isError } = usePublicStatus(
    slug,
    initialData,
  );
  const { map, leaderboard, online } = status;
  const fill =
    online && status.maxPlayers
      ? Math.min(100, (status.playerCount / status.maxPlayers) * 100)
      : 0;

  const side = [
    online && status.players && (
      <Section
        key="players"
        icon={Users}
        title="Players"
        aside={
          <Badge variant="secondary" className="tabular-nums">
            {status.players.length}
          </Badge>
        }
      >
        {status.players.length === 0 ? (
          <Empty text="Nobody is online right now." />
        ) : (
          <ul className="flex flex-col">
            {status.players.map((player, i) => (
              <li
                key={i}
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-muted/50"
              >
                <TmName text={player.name} className="min-w-0 flex-1" />
                {player.spectator && (
                  <Eye
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-label="Spectator"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    ),
    status.matches && (
      <Section key="matches" icon={History} title="Recent matches">
        {status.matches.length === 0 ? (
          <Empty text="No matches recorded yet." />
        ) : (
          <ul className="flex flex-col">
            {status.matches.map((match, i) => (
              <li
                key={i}
                className="flex flex-col gap-0.5 rounded-md px-3 py-2 hover:bg-muted/50"
              >
                <TmName text={match.mapName} className="text-sm" />
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {match.mode}
                  <span aria-hidden>·</span>
                  <Ago iso={match.playedAt} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    ),
  ].filter(Boolean);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 p-4 sm:p-6 lg:py-10">
      <Card className={cn(CARD, "relative gap-0 overflow-hidden py-0")}>
        {map?.thumbnailUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={map.thumbnailUrl}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full scale-125 object-cover opacity-30 blur-3xl"
          />
        )}
        <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          {map?.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={map.thumbnailUrl}
              alt={`Thumbnail of the current map`}
              className="aspect-video w-full rounded-lg object-cover shadow-lg ring-1 ring-white/10 sm:aspect-square sm:size-32"
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <StatusPill online={online} />
            <h1 className="min-w-0 text-2xl font-bold tracking-tight sm:text-3xl">
              <TmName text={status.name} className="block" />
            </h1>
            {online && map && (
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <TmName text={map.name} className="text-foreground" />
                {map.author && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="flex min-w-0 gap-1">
                      by <TmName text={map.author} />
                    </span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        {online && (
          <div className="relative grid grid-cols-2 gap-px border-t bg-border sm:grid-cols-4">
            <Stat icon={Users} label="Players">
              {playerCountLabel(status.playerCount, status.maxPlayers)}
              {status.maxPlayers ? (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-green-500"
                    style={{ width: `${fill}%` }}
                  />
                </div>
              ) : null}
            </Stat>
            <Stat icon={Gamepad2} label="Mode">
              {status.mode ?? "-"}
            </Stat>
            <Stat icon={Timer} label="Author time">
              <span className="font-mono">
                {map?.authorTime ? formatTime(map.authorTime) : "-"}
              </span>
            </Stat>
            <Stat icon={Trophy} label="Server record">
              <span className="font-mono">
                {status.records?.[0] ? formatTime(status.records[0].time) : "-"}
              </span>
            </Stat>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div
          className={cn(
            "flex min-w-0 flex-col gap-4",
            side.length > 0 ? "lg:col-span-2" : "lg:col-span-3",
          )}
        >
          {!online && (
            <Card
              className={cn(
                CARD,
                "py-10 text-center text-sm text-muted-foreground",
              )}
            >
              This server is currently offline.
            </Card>
          )}

          {online && leaderboard && (
            <Section
              icon={Flag}
              title="Live leaderboard"
              aside={
                leaderboard.isWarmUp && <Badge variant="outline">Warm-up</Badge>
              }
            >
              {leaderboard.teams && (
                <div className="grid grid-cols-2 gap-2 p-2">
                  {leaderboard.teams.map((team, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2"
                    >
                      <TmName text={team.name} className="min-w-0 text-sm" />
                      <span className="font-mono text-lg font-semibold tabular-nums">
                        {team.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {leaderboard.rows.length === 0 ? (
                <Empty text="No results yet on this map." />
              ) : (
                <ol className="flex flex-col">
                  {leaderboard.rows.map((row, i) => (
                    <RankRow
                      key={i}
                      rank={row.rank}
                      name={row.name}
                      score={
                        rowScore(leaderboard.kind, row) +
                        (leaderboard.kind === "points" ? " pts" : "")
                      }
                    />
                  ))}
                </ol>
              )}
            </Section>
          )}

          {status.records && (
            <Section icon={Trophy} title="Server records">
              {status.records.length === 0 ? (
                <Empty text="No records on this map yet." />
              ) : (
                <ol className="flex flex-col">
                  {status.records.map((record, i) => (
                    <RankRow
                      key={i}
                      rank={record.rank}
                      name={record.name}
                      score={record.time > 0 ? formatTime(record.time) : "-"}
                      meta={<Ago iso={record.drivenAt} />}
                    />
                  ))}
                </ol>
              )}
            </Section>
          )}
        </div>

        {side.length > 0 && (
          <div className="flex min-w-0 flex-col gap-4">{side}</div>
        )}
      </div>

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-muted-foreground">
        <span>
          Last updated <Ago iso={status.updatedAt} />
          {isError && " (refresh failed)"}
        </span>
        <a
          href={SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-foreground hover:underline"
        >
          Powered by {SITE_NAME}
        </a>
      </footer>
    </div>
  );
}
