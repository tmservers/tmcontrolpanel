"use client";

import { completeGuide } from "@/actions/database/guide";
import { useSidebar } from "@/components/ui/sidebar";
import {
  planSteps,
  stepBody,
  tours,
  type TourId,
  type TourStep,
  type TourContext as TourStepContext,
} from "@/lib/tour";
import { hasPermissionSync } from "@/lib/utils";
import { useServers } from "@/providers/servers-provider";
import { routePermissions, routes } from "@/routes";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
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

  const ctx = useMemo<TourStepContext>(
    () => ({
      hasServers: servers.length > 0,
      canAddServer: hasPermissionSync(
        session,
        routePermissions.admin.servers.create,
      ),
      canUseHetzner: hasPermissionSync(
        session,
        routePermissions.admin.hetzner.create,
      ),
      login: session?.user.login ?? "",
    }),
    [servers.length, session],
  );
  // start() plans after a delay; read the context as it is by then
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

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
        setPlan(planSteps(tours[id], ctxRef.current, isAvailable));
        setPos(0);
      }, delay);
    },
    [isMobile, open, setOpen, setOpenMobile, setPinned],
  );

  const close = useCallback(() => {
    if (tourId && !session?.user.guideCompleted) {
      // Saved on the account, so the guide doesn't return on other browsers
      void completeGuide().then((res) => {
        if (res.error) toast.error("Couldn't save that you finished the guide");
      });
    }
    setTourId(null);
    setPos(-1);
    if (isMobile) setOpenMobile(false);
    setPinned(false);
  }, [
    tourId,
    session?.user.guideCompleted,
    isMobile,
    setOpenMobile,
    setPinned,
  ]);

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

  // First visit: start on the dashboard once servers are known
  useEffect(() => {
    if (autostarted.current || !session) return;
    if (serversLoading || pathname !== routes.dashboard) return;
    autostarted.current = true;
    if (!session.user.guideCompleted) start("welcome");
  }, [session, serversLoading, pathname, start]);

  return (
    <TourContext.Provider value={{ start }}>
      {children}
      {step && (
        <TourOverlay
          step={step}
          body={stepBody(step, ctx)}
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
