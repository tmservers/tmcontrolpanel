import { Skeleton } from "../ui/skeleton";

// Generic page stand-in: the PageHeader shape followed by a content block.
// Stays invisible for 300ms and then fades in, so pages that render quickly don't flash it.
export default function PageSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-6 animate-in fade-in duration-300 fill-mode-backwards [--tw-animation-delay:300ms]"
    >
      <span className="sr-only">Loading page</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3 w-full max-w-xl" />
      </div>
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}
