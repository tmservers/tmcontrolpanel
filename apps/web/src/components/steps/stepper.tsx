import { cn } from "@/lib/utils";

// Progress bar with one labelled segment per step
export default function Stepper({
  steps,
  current,
}: {
  steps: string[];
  current: number;
}) {
  return (
    <ol
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className="flex min-w-0 flex-col gap-1"
        >
          <span
            className={cn(
              "h-1 rounded-full",
              index <= current ? "bg-primary" : "bg-muted",
            )}
          />
          <span
            className={cn(
              "truncate text-xs",
              index === current ? "font-medium" : "text-muted-foreground",
            )}
            title={label}
          >
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}
