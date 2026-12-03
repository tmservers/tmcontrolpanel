"use client";

import { getAccountDeletionImpact } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useAccountDeletionImpact = (enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.accountDeletionImpact(),
    queryFn: ({ signal }) =>
      unwrap(getAccountDeletionImpact(signal), "GetAccountDeletionImpactError"),
    enabled,
    // Roles can change between openings; read them again every time.
    staleTime: 0,
  });
