"use client";

import { useCallback, useState } from "react";

const STORAGE_KEY = "command-palette-recent";
const MAX_RECENT = 5;

// Palette picks such as "action:help", "command:game.scriptName", "page:/server/x/maps" or "server:x"
export type RecentItem = string;

function read(): RecentItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw
          .filter((v): v is string => typeof v === "string")
          .slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function useRecentItems() {
  // The palette only mounts in the browser, so localStorage is safe here
  const [items] = useState<RecentItem[]>(read);

  // Saved for the next opening; the open palette keeps its order stable
  const remember = useCallback((item: RecentItem) => {
    const next = [item, ...read().filter((i) => i !== item)].slice(
      0,
      MAX_RECENT,
    );
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked; recent items are optional
    }
  }, []);

  return { items, remember };
}
