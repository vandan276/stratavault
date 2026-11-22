import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-[#166534]/20 bg-[#e6f8b5] text-[#0d3116] dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/15 dark:text-[#ccf852]",
        secondary:
          "border-hairline bg-subtle text-body",
        verified:
          "border-emerald-600/25 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
        failed:
          "border-red-600/25 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-400",
        warning:
          "border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
        violet:
          "border-[#166534]/25 bg-[#0d2b14] text-[#d5fa69] dark:border-[#b8f22c]/35 dark:bg-[#b8f22c]/15 dark:text-[#ccf852]",
        outline:
          "border-hairline bg-transparent text-heading",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
