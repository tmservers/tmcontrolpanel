import { toApiChatLogEntry } from "@/lib/public-api/dto";
import { publicApiRoute } from "@/lib/public-api/route";
import { searchChatLogAs } from "@/services/database/chat-messages";
import { listChatLog } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  listChatLog,
  async ({ actor, params, query }) => {
    const { entries, nextCursor } = await searchChatLogAs(
      actor,
      params.serverId,
      {
        login: query.login,
        text: query.text,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
        cursor: query.cursor,
        limit: query.limit,
      },
    );
    return { data: entries.map(toApiChatLogEntry), nextCursor };
  },
);
