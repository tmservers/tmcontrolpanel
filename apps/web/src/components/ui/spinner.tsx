import { cn } from "@/lib/utils";
import { IconLoader2 } from "@tabler/icons-react";

// Inline busy indicator; children become the visible label, otherwise it's announced as "Loading"
function Spinner({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-2 text-muted-foreground",
        className,
      )}
    >
      <IconLoader2 className="size-4 shrink-0 animate-spin" aria-hidden />
      {children ?? <span className="sr-only">Loading</span>}
    </span>
  );
}

export { Spinner };
