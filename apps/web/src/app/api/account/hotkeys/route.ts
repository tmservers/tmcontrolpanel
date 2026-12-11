import { apiRoute } from "@/lib/api-route";
import { getHotkeySettings } from "@/services/database/account";

export const GET = apiRoute(async () => getHotkeySettings());
