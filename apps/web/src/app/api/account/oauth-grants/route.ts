import { apiRoute } from "@/lib/api-route";
import { getOAuthGrants } from "@/services/database/oauth-grants";

export const GET = apiRoute(async ({ query }) =>
  getOAuthGrants(query.get("all") === "1"),
);
