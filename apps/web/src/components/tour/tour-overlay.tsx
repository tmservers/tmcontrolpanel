"use client";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { TourStep } from "@/lib/tour";
import { IconX } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const PAD = 6;
const GAP = 12;
const MARGIN = 8;
const WIDTH = 320;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function findTourTarget(id?: string): HTMLElement | null {
  if (!id) return null;
  return document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
}

// Rendered and inside the viewport horizontally (collapsed sidebars sit off-screen)
export function isTourTargetVisible(el: HTMLElement | null): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth
  );
}

function sameBox(a: Box | null, b: Box | null) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.top === b.top &&
      a.left === b.left &&
      a.width === b.width &&
      a.height === b.height)
  );
}

// Prefer right of the target (sidebar), then below, above, left
function placeCard(box: Box | null, h: number, vw: number, vh: number) {
  const width = Math.min(WIDTH, vw - MARGIN * 2);
  const clampX = (x: number) =>
    Math.min(Math.max(x, MARGIN), vw - width - MARGIN);
  const clampY = (y: number) => Math.min(Math.max(y, MARGIN), vh - h - MARGIN);

  if (!box)
    return { top: clampY((vh - h) / 2), left: clampX((vw - width) / 2), width };

  const right = box.left + box.width;
  const bottom = box.top + box.height;
  if (right + GAP + width <= vw - MARGIN)
    return { top: clampY(box.top), left: right + GAP, width };
  if (bottom + GAP + h <= vh - MARGIN)
    return { top: bottom + GAP, left: clampX(box.left), width };
  if (box.top - GAP - h >= MARGIN)
    return { top: box.top - GAP - h, left: clampX(box.left), width };
  if (box.left - GAP - width >= MARGIN)
    return { top: clampY(box.top), left: box.left - GAP - width, width };
  return { top: vh - h - MARGIN, left: clampX(box.left), width };
}

export function TourOverlay({
  step,
  body,
  position,
  total,
  onNext,
  onBack,
  onClose,
}: {
  step: TourStep;
  body: string;
  position: number;
  total: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const [box, setBox] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const isLast = position === total;

  // Follow the target every frame: sidebar animations, collapsibles and scrolling move it
  useEffect(() => {
    let frame = 0;
    let scrolled = false;
    // undefined forces the first frame to replace the previous step's box
    let last: Box | null | undefined = undefined;
    const tick = () => {
      const target = findTourTarget(step.target);
      let next: Box | null = null;
      if (target) {
        const r = target.getBoundingClientRect();
        // Scroll once the anchor exists; mobile sheet items mount a moment later
        if (!scrolled) {
          scrolled = true;
          if (r.top < 0 || r.bottom > window.innerHeight) {
            target.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        }
        next = {
          top: r.top - PAD,
          left: r.left - PAD,
          width: r.width + PAD * 2,
          height: r.height + PAD * 2,
        };
      }
      if (last === undefined || !sameBox(last, next)) {
        last = next;
        setBox(next);
      }
      setViewport((v) =>
        v.w === window.innerWidth && v.h === window.innerHeight
          ? v
          : { w: window.innerWidth, h: window.innerHeight },
      );
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step.target]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [step, viewport.w]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [step.id]);

  // Modal: pull focus back when something behind it (e.g. a closing menu) grabs it
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      if (!cardRef.current?.contains(e.target as Node)) {
        nextRef.current?.focus();
      }
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") onNext();
      else if (e.key === "ArrowLeft") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onBack, onClose]);

  const place = placeCard(box, cardHeight, viewport.w, viewport.h);

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      {/* Swallows clicks so the highlighted UI is shown, not used */}
      <div
        className={box ? "absolute inset-0" : "absolute inset-0 bg-black/60"}
      />
      {box && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-lg ring-2 ring-primary transition-all duration-200 ease-out"
          style={{
            ...box,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.6)",
          }}
        />
      )}
      <Card
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="absolute gap-4 py-4 shadow-lg transition-[top,left] duration-200 ease-out"
        style={{
          top: place.top,
          left: place.left,
          width: place.width,
          // Transparent (not hidden) until measured, so it can already take focus
          opacity: cardHeight ? 1 : 0,
        }}
      >
        <CardHeader className="px-4">
          <div className="flex items-start justify-between gap-2">
            <CardTitle id="tour-title">{step.title}</CardTitle>
            <Button
              variant="ghost"
              size="icon"
              className="-mt-1 -mr-2 size-7"
              aria-label="Close guide"
              onClick={onClose}
            >
              <IconX />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-4">
          <CardDescription id="tour-body">{body}</CardDescription>
        </CardContent>
        <CardFooter className="flex items-center justify-between gap-2 px-4">
          <span className="text-xs text-muted-foreground tabular-nums">
            {position} of {total}
          </span>
          <div className="flex gap-2">
            {position > 1 && (
              <Button variant="outline" size="sm" onClick={onBack}>
                Back
              </Button>
            )}
            <Button ref={nextRef} size="sm" onClick={onNext}>
              {isLast ? "Finish" : "Next"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>,
    document.body,
  );
}
