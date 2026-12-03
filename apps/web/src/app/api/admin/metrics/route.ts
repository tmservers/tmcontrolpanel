import { apiRoute } from "@/lib/api-route";
import { getMetricsSummary } from "@/services/metrics";
export const GET = apiRoute(() => getMetricsSummary());
