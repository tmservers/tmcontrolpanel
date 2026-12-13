import { apiRoute } from "@/lib/api-route";
import { getShareCandidates } from "@/services/database/custom-dashboards";

export const GET = apiRoute(async () => getShareCandidates());
