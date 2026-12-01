import { Skeleton } from "../ui/skeleton";
import FormElementSkeleton from "./form-element";

// Stand-in for a form whose options are still loading
export default function FormSkeleton({
  fields = 3,
  submit = true,
}: {
  fields?: number;
  submit?: boolean;
}) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Loading form</span>
      {Array.from({ length: fields }, (_, i) => (
        <FormElementSkeleton key={i} />
      ))}
      {submit && <Skeleton className="h-8 w-24 self-end" />}
    </div>
  );
}
