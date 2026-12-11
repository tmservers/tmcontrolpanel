import { apiRoute } from "@/lib/api-route";
import { getApiTokenTargets } from "@/services/database/api-keys";

export const GET = apiRoute(async () => getApiTokenTargets());
