import { paginatedRoute } from "@/lib/api-route";
import { getCloudProjectsPaginated } from "@/services/database/cloud-projects";

export const GET = paginatedRoute(getCloudProjectsPaginated);
