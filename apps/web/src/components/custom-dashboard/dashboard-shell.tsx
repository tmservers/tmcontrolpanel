"use client";

import { useFullscreen } from "@/hooks/use-fullscreen";
import { cn } from "@/lib/utils";
import { createContext, useContext, useRef } from "react";

type DashboardShellContextType = ReturnType<typeof useFullscreen> & {
  // The open editor reports unsaved layout changes so switching can warn first
  dirtyRef: React.RefObject<boolean>;
};

const DashboardShellContext = createContext<DashboardShellContextType | null>(
  null,
);

export const useDashboardShell = () => {
  const ctx = useContext(DashboardShellContext);
  if (!ctx) {
    throw new Error("useDashboardShell must be used inside DashboardShell");
  }
  return ctx;
};

// Lives in the dashboards layout so expand/fullscreen survive switching dashboards
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const fullscreen = useFullscreen();
  const dirtyRef = useRef(false);

  return (
    <DashboardShellContext.Provider value={{ ...fullscreen, dirtyRef }}>
      <div
        className={cn(
          "h-full",
          // Below dialogs and popovers (z-50) so they still open on top
          fullscreen.active &&
            "fixed inset-0 z-40 overflow-auto bg-background p-4",
        )}
      >
        {children}
      </div>
    </DashboardShellContext.Provider>
  );
}
