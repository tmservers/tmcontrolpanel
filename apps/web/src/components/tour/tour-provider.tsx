"use client";

import { useSidebar } from "@/components/ui/sidebar";
import {
  isTourDone,
  markTourDone,
  planSteps,
  stepBody,
  tours,
  type TourId,
  type TourStep,
} from "@/lib/tour";
import { useServers } from "@/providers/servers-provider";
import { routes } from "@/routes";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  findTourTarget,
  isTourTargetVisible,
  TourOverlay,
} from "./tour-overlay";

// Let the sidebar / mobile sheet finish opening before anchors are measured
const SIDEBAR_SETTLE_MS = 300;
const SHEET_SETTLE_MS = 550;

interface TourContextValue {
  start: (tourId: TourId) => void;
}

const TourContext = createContext<TourContextValue | null>(null);

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used within a TourProvider");
  return ctx;
}

// Centered steps are always shown; anchored ones only when their anchor is on screen
function isAvailable(step: TourStep) {
  return !step.target || isTourTargetVisible(findTourTarget(step.target));
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const { servers, loading: serversLoading } = useServers();
  const { open, setOpen, isMobile, setOpenMobile, setPinned } = useSidebar();
  const pathname = usePathname();
  const [tourId, setTourId] = useState<TourId | null>(null);
  const [plan, setPlan] = useState<number[]>([]);
  const [pos, setPos] = useState(-1);
  const autostarted = useRef(false);
  const userId = session?.user.id;

  const step = tourId && pos >= 0 ? tours[tourId][plan[pos]] : undefined;

  const start = useCallback(
    (id: TourId) => {
      setTourId(id);
      setPos(-1);
      let delay = 0;
      if (isMobile) {
        // Open the sheet so its items can be measured for the plan
        setPinned(true);
        setOpenMobile(true);
        delay = SHEET_SETTLE_MS;
      } else if (!open) {
        setOpen(true);
        delay = SIDEBAR_SETTLE_MS;
      }
      setTimeout(() => {
        setPlan(planSteps(tours[id], isAvailable));
        setPos(0);
      }, delay);
    },
    [isMobile, open, setOpen, setOpenMobile, setPinned],
  );

  const close = useCallback(() => {
    if (tourId && userId) markTourDone(localStorage, tourId, userId);
    setTourId(null);
    setPos(-1);
    if (isMobile) setOpenMobile(false);
    setPinned(false);
  }, [tourId, userId, isMobile, setOpenMobile, setPinned]);

  const next = useCallback(() => {
    if (pos + 1 >= plan.length) close();
    else setPos(pos + 1);
  }, [pos, plan.length, close]);

  const back = useCallback(() => {
    if (pos > 0) setPos(pos - 1);
  }, [pos]);

  // Mobile: slide the sheet in for sidebar steps and out for page steps; centered cards leave it be
  useEffect(() => {
    if (step?.target && isMobile) setOpenMobile(!!step.sidebar);
  }, [step, isMobile, setOpenMobile]);

  // First visit of a panel admin: start on the dashboard once servers are known
  useEffect(() => {
    if (autostarted.current || !userId || !session?.user.admin) return;
    if (serversLoading || pathname !== routes.dashboard) return;
    autostarted.current = true;
    if (!isTourDone(localStorage, "admin", userId)) start("admin");
  }, [userId, session?.user.admin, serversLoading, pathname, start]);

  return (
    <TourContext.Provider value={{ start }}>
      {children}
      {step && (
        <TourOverlay
          step={step}
          body={stepBody(step, { hasServers: servers.length > 0 })}
          position={pos + 1}
          total={plan.length}
          onNext={next}
          onBack={back}
          onClose={close}
        />
      )}
    </TourContext.Provider>
  );
}
