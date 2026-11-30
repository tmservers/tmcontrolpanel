import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { PaginationResponse, ServerResponse } from "@/types/responses";
import { PaginationState } from "@tanstack/react-table";
import { ChatMessages, Prisma } from "@tmcontrolpanel/db";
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
