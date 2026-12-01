"use client";

import { PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/table/data-table";
import { PaginationTable } from "@/components/table/pagination-table";
import { TmText } from "@/components/tm-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayerProfile } from "@/hooks/use-player-profile";
import { formatDuration } from "@/lib/utils";
import type { PlayerProfile } from "@/services/database/player-profiles";
import { IconExternalLink } from "@tabler/icons-react";
import { ColumnDef } from "@tanstack/react-table";
import { loginToAccountId } from "@tmcontrolpanel/shared";
import type { ReactNode } from "react";
import { ChatMessageText } from "./chat-message-text";
import {
  createRecordColumns,
  formatDate,
  groupBanColumns,
  moderationColumns,
  nicknameColumns,
  serverColumns,
} from "./player-profile-columns";

// A titled block; tables bring their own card, so the section itself has none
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
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">{title}</h2>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}

// For content that isn't a table
function Panel({ children }: { children: ReactNode }) {
  return (
    <Card className="py-4">
      <CardContent>{children}</CardContent>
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
    return (
      <Panel>
        <p className="text-muted-foreground">{empty}</p>
      </Panel>
    );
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
      <Panel>
        {chat.length === 0 ? (
          <p className="text-muted-foreground">No messages stored.</p>
        ) : (
          <ul className="flex max-h-96 flex-col gap-3 overflow-y-auto">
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
      </Panel>
    </Section>
  );
}

// The same player on community sites; they key players by account id
function ExternalProfiles({ login }: { login: string }) {
  const accountId = loginToAccountId(login);
  if (!accountId) return null;
  const sites = [
    {
      label: "Trackmania.io",
      href: `https://trackmania.io/#/player/${accountId}`,
    },
    { label: "Trackmania.name", href: `https://trackmania.name/${accountId}` },
  ];
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {sites.map((site) => (
        <Button key={site.label} variant="outline" size="sm" asChild>
          <a href={site.href} target="_blank" rel="noopener noreferrer">
            {site.label}
            <IconExternalLink aria-hidden="true" />
          </a>
        </Button>
      ))}
    </div>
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
      <Card className="py-4">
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
    <div className="flex flex-col gap-8">
      <PageHeader
        title={<TmText text={profile.nickName ?? profile.login} />}
        description={profile.login}
        actions={
          <div className="flex flex-col items-end gap-2">
            {online.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {online.map((s) => (
                  <Badge key={s.serverId}>Online on {s.serverName}</Badge>
                ))}
              </div>
            )}
            <ExternalProfiles login={profile.login} />
          </div>
        }
      />

      <Panel>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Stat
            label="First seen"
            value={profile.firstSeen ? formatDate(profile.firstSeen) : "Never"}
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
      </Panel>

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
        <Panel>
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
        </Panel>
        <PaginationTable
          createColumns={createRecordColumns}
          endpoint={`/api/players/${encodeURIComponent(profile.login)}/records`}
          filter
        />
      </Section>

      {profile.moderation && <Moderation moderation={profile.moderation} />}
      {profile.chat && <RecentChat chat={profile.chat} />}
    </div>
  );
}
