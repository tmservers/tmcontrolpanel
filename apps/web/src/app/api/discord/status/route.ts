import { apiRoute } from "@/lib/api-route";
import { getDiscordStatus } from "@/services/database/discord-integration";

export const GET = apiRoute(() => getDiscordStatus());
