"use client";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { IconInfoCircle } from "@tabler/icons-react";
import { Slot } from "radix-ui";
import * as React from "react";

type Side = React.ComponentProps<typeof TooltipContent>["side"];

// Shows a short tooltip on hover, keyboard focus, or a tap on non-interactive content. Renders the child unchanged when label is empty.
// Set `wrap` for disabled controls or non-focusable content: disabled elements get no pointer events.
// Other props (from an asChild parent such as DialogTrigger) are forwarded to the child.
function Hint({
  label,
  side,
  delay,
  wrap,
  className,
  children,
  ...rest
}: {
  label: React.ReactNode;
  side?: Side;
  // Milliseconds of hover before it opens; defaults to the provider's instant open
  delay?: number;
  wrap?: boolean;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "children"> & {
    ref?: React.Ref<HTMLElement>;
  }) {
  const forwarded =
    Object.keys(rest).length > 0 ? (
      <Slot.Root {...rest}>{children}</Slot.Root>
    ) : (
      children
    );

  if (label === null || label === undefined || label === "") return forwarded;

  return (
    <Tooltip delayDuration={delay}>
      <TooltipTrigger asChild>
        {wrap ? (
          <span tabIndex={0} className={cn("inline-flex", className)}>
            {forwarded}
          </span>
        ) : (
          forwarded
        )}
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-64">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

// Info icon that explains a non-obvious setting
function InfoHint({
  text,
  label = "More info",
  side,
  size = 14,
  className,
}: {
  text: React.ReactNode;
  label?: string;
  side?: Side;
  size?: number;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild openOnTap>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "inline-flex cursor-help text-muted-foreground hover:text-foreground",
            className,
          )}
        >
          <IconInfoCircle size={size} />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-64">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

// Icon-only button with a tooltip and matching accessible name.
// When disabled, `disabledReason` replaces the label in the tooltip.
function IconButton({
  label,
  disabledReason,
  wrapperClassName,
  side,
  delay,
  size = "icon",
  variant = "ghost",
  type = "button",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "aria-label"> & {
  label: string;
  disabledReason?: string;
  // Applied to the focusable wrapper used while disabled (e.g. responsive visibility)
  wrapperClassName?: string;
  side?: Side;
  delay?: number;
}) {
  const button = (
    <Button
      aria-label={label}
      size={size}
      variant={variant}
      type={type}
      {...props}
    />
  );

  if (props.disabled) {
    return (
      <Hint
        label={disabledReason ?? label}
        side={side}
        delay={delay}
        wrap
        className={wrapperClassName}
      >
        {button}
      </Hint>
    );
  }

  return (
    <Hint label={label} side={side} delay={delay}>
      {button}
    </Hint>
  );
}

export { Hint, IconButton, InfoHint };
