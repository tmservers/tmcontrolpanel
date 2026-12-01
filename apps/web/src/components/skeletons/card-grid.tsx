import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/skeleton";

// Placeholder for a responsive grid of map or mappack cards
export default function CardGridSkeleton({
  count = 6,
  className,
  cardClassName = "h-72",
}: {
  count?: number;
  className?: string;
  cardClassName?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        "grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4 gap-4",
        className,
      )}
    >
      <span className="sr-only">Loading</span>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cardClassName} />
      ))}
    </div>
  );
}
