"use client";

import { PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/table/data-table";
import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { formatDuration } from "@/lib/utils";
import type { PlayerProfile } from "@/services/database/player-profiles";
import { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { ChatMessageText } from "./chat-message-text";
import {
  formatDate,
  groupBanColumns,
  moderationColumns,
  nicknameColumns,
  recordColumns,
  serverColumns,
} from "./player-profile-columns";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

function SectionTable<T>({
  columns,
  data,
  empty,
  pagination,
}: {
  columns: ColumnDef<T>[];
  data: T[];
  empty: string;
  pagination?: boolean;
}) {
  if (data.length === 0) {
    return <p className="text-muted-foreground">{empty}</p>;
  }
  return <DataTable columns={columns} data={data} pagination={pagination} />;
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

function Moderation({
  moderation,
}: {
  moderation: NonNullable<PlayerProfile["moderation"]>;
}) {
  return (
    <>
      <Section title="Moderation history">
        <SectionTable
          columns={moderationColumns}
          data={moderation.entries}
          empty="No moderation actions found."
          pagination
        />
      </Section>
      <Section title="Group bans">
        <SectionTable
          columns={groupBanColumns}
          data={moderation.groupBans}
          empty="Not banned in any group you moderate."
        />
      </Section>
    </>
  );
}

function RecentChat({ chat }: { chat: NonNullable<PlayerProfile["chat"]> }) {
  return (
    <Section
      title="Recent chat"
      description="From servers you moderate that have Chat Log turned on."
    >
      {chat.length === 0 ? (
        <p className="text-muted-foreground">No messages stored.</p>
      ) : (
        <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
          {chat.map((entry) => (
            <li key={entry.id} className="flex flex-col">
              <span className="text-muted-foreground">
                {entry.serverName} ·{" "}
                <time dateTime={entry.createdAt.toISOString()}>
                  {formatDate(entry.createdAt)}
                </time>
              </span>
              <ChatMessageText entry={entry} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export default function PlayerProfileView({ login }: { login: string }) {
  const query = usePlayerProfile(login);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true">
        <span className="sr-only">Loading player profile</span>
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <p role="alert" className="text-destructive">
            Failed to load player profile: {query.error.message}
          </p>
          <Button variant="outline" onClick={() => query.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const profile = query.data;
  const online = profile.servers.filter((s) => s.online);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={<TmText text={profile.nickName ?? profile.login} />}
        description={profile.login}
        actions={
          online.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {online.map((s) => (
                <Badge key={s.serverId}>Online on {s.serverName}</Badge>
              ))}
            </div>
          )
        }
      />

      <Card>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="First seen"
              value={
                profile.firstSeen ? formatDate(profile.firstSeen) : "Never"
              }
            />
            <Stat
              label="Last seen"
              value={profile.lastSeen ? formatDate(profile.lastSeen) : "Never"}
            />
            <Stat
              label="Total playtime"
              value={formatDuration(profile.totalPlaytimeMs)}
            />
          </dl>
        </CardContent>
      </Card>

      <Section title="Known nicknames">
        <SectionTable
          columns={nicknameColumns}
          data={profile.nicknames}
          empty="No nicknames seen yet."
          pagination={profile.nicknames.length > 10}
        />
      </Section>

      <Section title="Playtime per server">
        <SectionTable
          columns={serverColumns}
          data={profile.servers}
          empty="No sessions recorded on your servers."
        />
      </Section>

      <Section title="Records and match results">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Stat
            label="Records"
            value={profile.stats.records.toLocaleString()}
          />
          <Stat
            label="Matches"
            value={profile.stats.matches.toLocaleString()}
          />
        </dl>
        <SectionTable
          columns={recordColumns}
          data={profile.records}
          empty="No records on your servers."
        />
      </Section>

      {profile.moderation && <Moderation moderation={profile.moderation} />}
      {profile.chat && <RecentChat chat={profile.chat} />}
    </div>
  );
}
