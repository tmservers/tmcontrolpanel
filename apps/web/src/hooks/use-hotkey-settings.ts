"use client";

import { getHotkeySettings } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

// Only changed through the settings page, which updates this cache itself
export const useHotkeySettings = () =>
  useQuery({
    queryKey: queryKeys.hotkeySettings(),
    queryFn: ({ signal }) =>
      unwrap(getHotkeySettings(signal), "GetHotkeySettingsError"),
    staleTime: Infinity,
  });
