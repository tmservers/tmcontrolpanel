import { lastMatchEventPass } from "@/actions/cloud/server-only/match-events";
import { doServerActionWithAuth } from "@/lib/actions";
import {
  SCHEDULER_STALE_MINUTES,
  type MatchEventStatus,
} from "@/lib/cloud/match-events";
import { getClient } from "@/lib/dbclient";
import { assertResourceId } from "@/lib/resource-id";
import {
  exportServerMatches,
  recordedMatches,
} from "@/services/database/matches";
import { ServerError, type ServerResponse } from "@/types/responses";
import "server-only";
import { viewPermissions } from "./servers";

const HISTORY_LIMIT = 100;

export interface MatchEventRow {
  id: string;
  name: string;
  status: MatchEventStatus;
  endRequested: boolean;
  note: string | null;
  startsAt: Date;
  endsAt: Date;
  leadMinutes: number;
  idleMinutes: number;
  maxOvertimeMinutes: number;
  serverType: string;
  location: string;
  groupId: string | null;
  includePlugins: boolean;
  allowFallback: boolean;
  hasJoinPassword: boolean;
  // Null when the setup or login was deleted after the event
  setup: { id: string; name: string } | null;
  login: string | null;
  // Set while the server is in the panel
  panelServerId: string | null;
  hasResults: boolean;
  createdBy: string | null;
}

export interface MatchSetupRow {
  id: string;
  name: string;
  sourceName: string;
  maps: string[];
  script: string;
  // Null when the source server used the default theme
  theme: string | null;
  guests: number;
  files: number;
  bytes: number;
  createdAt: Date;
}

export interface MatchEventsOverview {
  events: MatchEventRow[];
  setups: MatchSetupRow[];
  logins: { id: string; login: string; inUse: boolean }[];
  // False when the GBX service stopped starting the steps; no server is made or deleted then
  schedulerRunning: boolean;
}

const RUNNING = ["creating", "configuring", "ready", "deleting"];

export async function getMatchEventsOverview(
  projectId: string,
): Promise<ServerResponse<MatchEventsOverview>> {
  assertResourceId(projectId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    const db = getClient();
    const [events, setups, sizes, logins] = await Promise.all([
      db.matchEvents.findMany({
        where: { projectId },
        include: {
          setup: { select: { id: true, name: true } },
          login: { select: { login: true } },
          createdBy: { select: { nickName: true } },
        },
        orderBy: { startsAt: "desc" },
        take: HISTORY_LIMIT,
      }),
      db.matchSetups.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
      }),
      db.matchSetupFiles.groupBy({
        by: ["setupId"],
        where: { setup: { projectId } },
        _count: true,
        _sum: { size: true },
      }),
      db.matchServerLogins.findMany({
        where: { projectId },
        select: {
          id: true,
          login: true,
          events: {
            where: { status: { in: ["scheduled", ...RUNNING] } },
            select: { id: true },
            take: 1,
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const serverIds = events.flatMap((e) => e.panelServerId ?? []);
    const recorded = await db.matches.groupBy({
      by: ["serverId"],
      where: recordedMatches({ in: serverIds }),
    });
    const lastPass = await lastMatchEventPass();
    const withResults = new Set(recorded.map((row) => row.serverId));
    const sizeOf = new Map(sizes.map((row) => [row.setupId, row]));

    return {
      events: events.map((event) => ({
        id: event.id,
        name: event.name,
        status: event.status as MatchEventStatus,
        endRequested: event.endRequested,
        note: event.note,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        leadMinutes: event.leadMinutes,
        idleMinutes: event.idleMinutes,
        maxOvertimeMinutes: event.maxOvertimeMinutes,
        serverType: event.serverType,
        location: event.location,
        groupId: event.groupId,
        includePlugins: event.includePlugins,
        allowFallback: event.allowFallback,
        hasJoinPassword: !!event.joinPassword,
        setup: event.setup,
        login: event.login?.login ?? null,
        panelServerId: RUNNING.includes(event.status)
          ? event.panelServerId
          : null,
        hasResults:
          !!event.panelServerId && withResults.has(event.panelServerId),
        createdBy: event.createdBy?.nickName ?? null,
      })),
      setups: setups.map((setup) => {
        const data = setup.data as {
          maps?: { name: string }[];
          game?: { script?: string };
          theme?: string | null;
          guests?: string[];
        };
        const size = sizeOf.get(setup.id);
        return {
          id: setup.id,
          name: setup.name,
          sourceName: setup.sourceName,
          maps: (data.maps ?? []).map((map) => map.name),
          script: data.game?.script ?? "",
          theme: data.theme ?? null,
          guests: data.guests?.length ?? 0,
          files: size?._count ?? 0,
          bytes: size?._sum.size ?? 0,
          createdAt: setup.createdAt,
        };
      }),
      logins: logins.map(({ id, login, events: used }) => ({
        id,
        login,
        inUse: used.length > 0,
      })),
      schedulerRunning:
        !!lastPass &&
        Date.now() - lastPass.getTime() < SCHEDULER_STALE_MINUTES * 60_000,
    };
  });
}

// CSV with every match recorded during the event, also after its server was deleted
export async function getMatchEventResults(
  projectId: string,
  eventId: string,
): Promise<ServerResponse<string>> {
  assertResourceId(projectId);
  assertResourceId(eventId);
  return doServerActionWithAuth(viewPermissions(projectId), async () => {
    const event = await getClient().matchEvents.findFirst({
      where: { id: eventId, projectId },
      select: { panelServerId: true },
    });
    if (!event?.panelServerId) {
      throw new ServerError("This event has no results", "NotFound");
    }
    return exportServerMatches(event.panelServerId);
  });
}
