"use client";

import { useCallback, useEffect, useState } from "react";

// "window": overlay filling the browser window; "screen": the same overlay plus browser fullscreen
export type FullscreenMode = "window" | "screen";

// Fullscreen goes on the whole document, not the overlay, so portals (dialogs, dropdowns, toasts)
// keep working; if the browser blocks it the overlay still fills the window
export function useFullscreen() {
  const [mode, setMode] = useState<FullscreenMode | null>(null);

  useEffect(() => {
    if (!mode) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [mode]);

  // Esc or the browser UI leaves browser fullscreen; drop the overlay with it
  useEffect(() => {
    if (mode !== "screen") return;
    const onChange = () => {
      if (!document.fullscreenElement) setMode(null);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [mode]);

  const enter = useCallback((next: FullscreenMode) => {
    setMode(next);
    if (next === "screen") {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const exit = useCallback(() => {
    setMode(null);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  // Leaving the page while fullscreen shouldn't strand the browser in fullscreen mode
  useEffect(
    () => () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    },
    [],
  );

  return { mode, active: mode !== null, enter, exit };
}
