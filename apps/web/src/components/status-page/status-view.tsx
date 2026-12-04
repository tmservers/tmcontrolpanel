"use client";

import {
  OnlineDot,
  playerCountLabel,
  rowScore,
  TmName,
} from "@/components/status-page/parts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePublicStatus } from "@/hooks/use-public-status";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { formatTime, formatTimeToAgo } from "@/lib/utils";
import type { PublicStatus } from "@tmcontrolpanel/shared";
import { Eye } from "lucide-react";
import type { ReactNode } from "react";

function Ago({ iso }: { iso: string }) {
  // Relative text differs between server and client render
  return <span suppressHydrationWarning>{formatTimeToAgo(new Date(iso))}</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="text-sm text-muted-foreground">{text}</p>
);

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
  const { map, leaderboard } = status;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <Card className="gap-3 py-4">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {map?.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={map.thumbnailUrl}
              alt=""
              className="aspect-video w-full rounded-md object-cover sm:w-56"
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <OnlineDot online={status.online} />
              <h1 className="min-w-0 text-xl font-semibold">
                <TmName text={status.name} className="block" />
              </h1>
              <Badge variant={status.online ? "default" : "destructive"}>
                {status.online ? "Online" : "Offline"}
              </Badge>
            </div>
            {status.online && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Map</dt>
                <dd className="min-w-0">
                  {map ? <TmName text={map.name} className="block" /> : "-"}
                </dd>
                <dt className="text-muted-foreground">Author</dt>
                <dd className="min-w-0">
                  {map ? <TmName text={map.author} className="block" /> : "-"}
                </dd>
                <dt className="text-muted-foreground">Mode</dt>
                <dd>{status.mode ?? "-"}</dd>
                <dt className="text-muted-foreground">Players</dt>
                <dd>
                  {playerCountLabel(status.playerCount, status.maxPlayers)}
                </dd>
              </dl>
            )}
          </div>
        </CardContent>
      </Card>

      {!status.online && (
        <Card className="gap-3 py-4">
          <CardContent className="py-8 text-center text-muted-foreground">
            This server is currently offline.
          </CardContent>
        </Card>
      )}

      {status.online && status.players && (
        <Section title={`Players (${status.players.length})`}>
          {status.players.length === 0 ? (
            <Empty text="Nobody is online right now." />
          ) : (
            <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {status.players.map((player, i) => (
                <li key={i} className="flex items-center gap-2">
                  <TmName text={player.name} />
                  {player.spectator && (
                    <Badge variant="secondary" className="gap-1">
                      <Eye className="size-3" />
                      Spectator
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {status.online && leaderboard && (
        <Section title="Live leaderboard">
          <div className="flex flex-col gap-3">
            {leaderboard.isWarmUp && (
              <Badge variant="outline" className="w-fit">
                Warm-up
              </Badge>
            )}
            {leaderboard.teams && (
              <div className="flex flex-wrap gap-2">
                {leaderboard.teams.map((team, i) => (
                  <Badge key={i} variant="secondary" className="gap-2">
                    <TmName text={team.name} />
                    <span className="font-mono">{team.points}</span>
                  </Badge>
                ))}
              </div>
            )}
            {leaderboard.rows.length === 0 ? (
              <Empty text="No results yet." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">#</TableHead>
                    <TableHead>Player</TableHead>
                    <TableHead className="text-right">
                      {leaderboard.kind === "points" ? "Points" : "Best time"}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leaderboard.rows.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{row.rank}</TableCell>
                      <TableCell className="max-w-0 truncate">
                        <TmName text={row.name} />
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {rowScore(leaderboard.kind, row)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </Section>
      )}

      {status.matches && (
        <Section title="Recent matches">
          {status.matches.length === 0 ? (
            <Empty text="No matches recorded yet." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mode</TableHead>
                  <TableHead>Map</TableHead>
                  <TableHead className="text-right">Played</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status.matches.map((match, i) => (
                  <TableRow key={i}>
                    <TableCell>{match.mode}</TableCell>
                    <TableCell className="max-w-0 truncate">
                      <TmName text={match.mapName} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Ago iso={match.playedAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      )}

      {status.records && (
        <Section title="Server records">
          {status.records.length === 0 ? (
            <Empty text="No records on this map yet." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">#</TableHead>
                  <TableHead>Player</TableHead>
                  <TableHead className="text-right">Time</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status.records.map((record, i) => (
                  <TableRow key={i}>
                    <TableCell>{record.rank}</TableCell>
                    <TableCell className="max-w-0 truncate">
                      <TmName text={record.name} />
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {record.time > 0 ? formatTime(record.time) : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Ago iso={record.drivenAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      )}

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
        <span>
          Last updated <Ago iso={status.updatedAt} />
          {isError && " (refresh failed)"}
        </span>
        <a
          href={SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline"
        >
          Powered by {SITE_NAME}
        </a>
      </footer>
    </div>
  );
}
