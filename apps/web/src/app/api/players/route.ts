import { apiRoute } from "@/lib/api-route";
import { searchPlayers } from "@/services/database/player-profiles";

export const GET = apiRoute(({ query }) => searchPlayers(query.get("q") ?? ""));
