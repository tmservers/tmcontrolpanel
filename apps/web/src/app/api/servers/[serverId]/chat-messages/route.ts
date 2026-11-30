import { apiRoute, paginationQuery, parseQuery } from "@/lib/api-route";
import { getChatMessagesPaginated } from "@/services/database/chat-messages";
import { z } from "zod";

// Empty filter fields from the table count as unset
const optionalDate = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.coerce.date().optional(),
);

const chatQuery = paginationQuery.extend({
  login: z.string().max(100).optional(),
  from: optionalDate,
  to: optionalDate,
});

export const GET = apiRoute<{ serverId: string }>(({ params, query }) => {
  const q = parseQuery(query, chatQuery);
  return getChatMessagesPaginated(
    params.serverId,
    { pageIndex: q.pageIndex, pageSize: q.pageSize },
    { field: q.sortField, order: q.sortOrder },
    q.filter,
    { login: q.login || undefined, from: q.from, to: q.to },
  );
});
