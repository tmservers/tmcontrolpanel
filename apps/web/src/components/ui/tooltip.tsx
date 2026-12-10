"use client";

import { cn } from "@/lib/utils";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import * as React from "react";

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

// Tapping one of these already does something, so a tap must not pin its tooltip open
const ACTION_SELECTOR =
  'a, button, label, input, select, textarea, summary, [role="button"], [role="option"], [role^="menuitem"]';

const TooltipOpenContext = React.createContext<{
  open: boolean;
  setOpen: (open: boolean) => void;
}>({ open: false, setOpen: () => {} });

// Holds the open state itself so TooltipTrigger can open it on a tap
function Tooltip({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const open = openProp ?? internalOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      setInternalOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const context = React.useMemo(() => ({ open, setOpen }), [open, setOpen]);

  return (
    <TooltipOpenContext.Provider value={context}>
      <TooltipPrimitive.Root
        data-slot="tooltip"
        open={open}
        onOpenChange={setOpen}
        {...props}
      />
    </TooltipOpenContext.Provider>
  );
}

// Radix tooltips ignore touch, so a tap toggles the tooltip here.
// Links, buttons and other controls are skipped unless `openOnTap` is set.
function TooltipTrigger({
  openOnTap = false,
  onPointerDown,
  onClick,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger> & {
  openOnTap?: boolean;
}) {
  const { open, setOpen } = React.useContext(TooltipOpenContext);
  // Set on touch pointerdown, before Radix closes an open tooltip
  const tapRef = React.useRef<{ wasOpen: boolean } | null>(null);

  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      onPointerDown={(event) => {
        tapRef.current =
          event.pointerType === "touch" ? { wasOpen: open } : null;
        onPointerDown?.(event);
      }}
      onClick={(event) => {
        const tap = tapRef.current;
        tapRef.current = null;
        onClick?.(event);
        if (!tap || event.defaultPrevented) return;
        if (!openOnTap && (event.target as Element).closest(ACTION_SELECTOR))
          return;
        // Stops Radix from closing the tooltip on click
        event.preventDefault();
        setOpen(!tap.wasOpen);
      }}
      {...props}
    />
  );
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
