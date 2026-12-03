import { apiRoute } from "@/lib/api-route";
import { getAccountDeletionImpact } from "@/services/database/account";

export const GET = apiRoute(async () => getAccountDeletionImpact());
