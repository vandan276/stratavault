import * as React from "react";
import { cn } from "@/lib/utils";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-10 w-full rounded-xl border border-hairline bg-surface px-3.5 py-2 text-sm text-heading shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal/30 dark:focus-visible:ring-gold/40 focus-visible:border-royal dark:focus-visible:border-gold disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
