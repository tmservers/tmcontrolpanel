import { cva } from "class-variance-authority";

// Mirrors the mira Input styles for custom input-like controls.
export const formControlVariants = cva(
  "rounded-md border border-input bg-input/20 px-2 py-0.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 md:text-xs/relaxed dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
  {
    variants: {
      size: {
        default: "h-7",
        sm: "h-6",
        auto: "min-h-7",
      },
    },
    defaultVariants: { size: "default" },
  },
);
