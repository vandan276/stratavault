import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-xl border border-hairline bg-surface px-3.5 py-2 text-sm text-heading placeholder:text-muted shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal/25 dark:focus-visible:ring-gold/30 focus-visible:border-royal dark:focus-visible:border-gold disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] w-full rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-sm text-heading placeholder:text-muted shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal/25 dark:focus-visible:ring-gold/30 focus-visible:border-royal dark:focus-visible:border-gold disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";
