import { doServerActionWithAuth } from "@/lib/actions";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import {
  PaginationResponse,
  ServerError,
  ServerResponse,
} from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { ChatMessages, Prisma } from "@tmcontrolpanel/db";
import { serverPermissions } from "@tmcontrolpanel/shared";
import "server-only";

export type ChatMessage = Pick<
  ChatMessages,
  "id" | "login" | "nickName" | "message" | "recipient" | "createdAt"
>;

export interface ChatMessageFilters {
  login?: string;
  from?: Date;
  to?: Date;
}

const SORTABLE = new Set(["createdAt", "login", "nickName"]);

const select = {
  id: true,
  login: true,
  nickName: true,
  message: true,
  recipient: true,
  createdAt: true,
} satisfies Prisma.ChatMessagesSelect;

// Moderators read the chat; the same roles as the players page
const chatRoles = (serverId: string) => [
  `servers:${serverId}:moderator`,
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:moderator`,
  `group:servers:${serverId}:admin`,
];

export async function getChatMessagesPaginated(
  serverId: string,
  pagination: PaginationState,
  sorting: { field: string; order: "asc" | "desc" },
  filter: string,
  filters: ChatMessageFilters,
): Promise<ServerResponse<PaginationResponse<ChatMessage>>> {
  return doServerActionWithAuth(chatRoles(serverId), async () => {
    const db = getClient();
    const where: Prisma.ChatMessagesWhereInput = { serverId };
    if (filters.login) where.login = filters.login;
    if (filters.from || filters.to) {
      where.createdAt = { gte: filters.from, lte: filters.to };
    }
    if (filter) {
      where.OR = [
        { message: { contains: filter } },
        { nickName: { contains: filter } },
        { login: { contains: filter } },
        { recipient: { contains: filter } },
      ];
    }

    const field = SORTABLE.has(sorting.field) ? sorting.field : "createdAt";
    const [totalCount, data] = await Promise.all([
      db.chatMessages.count({ where }),
      db.chatMessages.findMany({
        where,
        select,
        skip: pagination.pageIndex * pagination.pageSize,
        take: pagination.pageSize,
        // id breaks ties between messages from the same millisecond
        orderBy: [{ [field]: sorting.order }, { id: sorting.order }],
      }),
    ]);
    return { data, totalCount };
  });
}

// Latest messages of one player on the server, newest first
export async function getRecentPlayerChat(
  serverId: string,
  login: string,
  limit = 50,
): Promise<ServerResponse<ChatMessage[]>> {
  return doServerActionWithAuth(chatRoles(serverId), () =>
    getClient().chatMessages.findMany({
      where: { serverId, login },
      select,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
  );
}

const DAY_MS = 24 * 60 * 60_000;

export interface ChatLogSearch {
  login?: string;
  text?: string;
  from?: Date;
  to?: Date;
  cursor?: string;
  limit: number;
}

// The cursor is the last row's time and id; the id breaks ties between messages from one millisecond
function decodeCursor(cursor: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    );
    const date = new Date(at);
    if (typeof id === "string" && !Number.isNaN(date.getTime())) {
      return { at: date, id };
    }
  } catch {
    // Falls through to the error below
  }
  throw new ServerError("Invalid cursor", "ValidationError");
}

const encodeCursor = (row: { createdAt: Date; id: string }) =>
  Buffer.from(JSON.stringify([row.createdAt.toISOString(), row.id])).toString(
    "base64url",
  );

// Newest-first page of the chat log for a moderator, only while the log is on and within its retention
export async function searchChatLogAs(
  actor: Actor,
  serverId: string,
  search: ChatLogSearch,
  now = new Date(),
) {
  requirePermission(actor, serverPermissions.moderator, serverId);

  const db = getClient();
  const server = await db.servers.findFirst({
    where: { id: serverId, deletedAt: null },
    select: { chatLogEnabled: true, chatLogRetentionDays: true },
  });
  if (!server) throw new ServerError("Server not found", "NotFound");
  if (!server.chatLogEnabled) {
    throw new ServerError(
      "The chat log is turned off for this server",
      "ChatLogDisabled",
    );
  }

  // Pruning runs hourly, so rows slightly past retention may still exist
  const oldest = new Date(now.getTime() - server.chatLogRetentionDays * DAY_MS);
  const from = search.from && search.from > oldest ? search.from : oldest;
  const and: Prisma.ChatMessagesWhereInput[] = [];
  if (search.cursor) {
    const { at, id } = decodeCursor(search.cursor);
    and.push({
      OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: id } }],
    });
  }
  if (search.text) {
    and.push({
      OR: [
        { message: { contains: search.text } },
        { nickName: { contains: search.text } },
      ],
    });
  }
  const rows = await db.chatMessages.findMany({
    where: {
      serverId,
      ...(search.login && { login: search.login }),
      createdAt: { gte: from, ...(search.to && { lte: search.to }) },
      ...(and.length > 0 && { AND: and }),
    },
    select,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: search.limit + 1,
  });
  const page = rows.slice(0, search.limit);
  return {
    entries: page,
    nextCursor:
      rows.length > search.limit ? encodeCursor(page[page.length - 1]) : null,
  };
}
