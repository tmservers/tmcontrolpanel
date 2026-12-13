import { Skeleton } from "@/components/ui/skeleton";

export function WidgetSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="h-full">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-full min-h-16 w-full" />
    </div>
  );
}
