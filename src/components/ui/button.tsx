import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 text-white shadow-md shadow-indigo-600/20 hover:from-indigo-500 hover:via-blue-500 hover:to-violet-500 hover:shadow-lg hover:shadow-indigo-600/30 hover:-translate-y-0.5 active:translate-y-0",
        gold:
          "bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-semibold shadow-md shadow-amber-500/25 hover:brightness-105 hover:shadow-lg hover:shadow-amber-500/35 hover:-translate-y-0.5 active:translate-y-0",
        secondary:
          "bg-subtle text-heading border border-hairline hover:bg-slate-200/70 dark:hover:bg-slate-800/80",
        outline:
          "border border-hairline bg-surface text-heading hover:border-indigo-500/40 hover:bg-subtle",
        ghost:
          "text-body hover:bg-subtle hover:text-heading",
        destructive:
          "bg-red-600 text-white hover:bg-red-700 shadow-xs",
        success:
          "bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-11 rounded-xl px-6 text-sm font-semibold",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
