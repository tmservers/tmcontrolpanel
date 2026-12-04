"use client";

import { formatBinding, formatBindingText } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1 font-mono text-[10px] font-medium text-muted-foreground select-none",
        className,
      )}
      {...props}
    />
  );
}

// Platform is only known in the browser; render PC labels until mounted
function useIsMac() {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(
      /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent),
    );
  }, []);
  return mac;
}

// Key caps for a binding such as "ctrl+k" or "g m", with a readable label for screen readers
export function HotkeyKeys({
  binding,
  className,
}: {
  binding: string | null | undefined;
  className?: string;
}) {
  const mac = useIsMac();
  if (!binding) return null;
  const steps = formatBinding(binding, mac);
  if (steps.length === 0) return null;

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span className="sr-only">{formatBindingText(binding, mac)}</span>
      <span aria-hidden className="inline-flex items-center gap-1">
        {steps.map((caps, i) => (
          <span key={i} className="inline-flex items-center gap-0.5">
            {i > 0 && (
              <span className="px-0.5 text-[10px] text-muted-foreground">
                then
              </span>
            )}
            {caps.map((cap, j) => (
              <Kbd key={j}>{cap}</Kbd>
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
