import { cva } from "class-variance-authority";

// Mirrors the upstream shadcn Input styles for custom input-like controls.
export const formControlVariants = cva(
  "rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
  {
    variants: {
      size: {
        default: "h-9",
        sm: "h-8",
        auto: "min-h-9",
      },
    },
    defaultVariants: { size: "default" },
  },
);
