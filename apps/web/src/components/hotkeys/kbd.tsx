"use client";

import { formatBindingText } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none [&_svg:not([class*='size-'])]:size-3",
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

// Shortcut label for a binding such as "ctrl+k" or "g m", styled like shadcn's CommandShortcut
export function HotkeyKeys({
  binding,
  className,
}: {
  binding: string | null | undefined;
  className?: string;
}) {
  const mac = useIsMac();
  if (!binding) return null;
  const text = formatBindingText(binding, mac);
  if (!text) return null;

  return (
    <span
      className={cn(
        "text-xs tracking-widest whitespace-nowrap text-muted-foreground group-data-selected/command-item:text-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}
