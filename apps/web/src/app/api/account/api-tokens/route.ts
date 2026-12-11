import { apiRoute } from "@/lib/api-route";
import { getMyApiTokens } from "@/services/database/api-keys";

export const GET = apiRoute(async () => getMyApiTokens());
