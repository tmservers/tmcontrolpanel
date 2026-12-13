"use client";

import { usePaginationAPI } from "@/hooks/use-pagination-api";
import type { MatchesWithMapAndRecords } from "@/services/database/matches";

const PAGE = { pageIndex: 0, pageSize: 10 };

// Newest recorded matches of a server (first page of the matches endpoint)
export const useRecentMatches = (serverId: string) =>
  usePaginationAPI<MatchesWithMapAndRecords>(
    `/api/servers/${encodeURIComponent(serverId)}/matches`,
    PAGE,
  );
