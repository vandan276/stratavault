import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border-2 border-[#0a0a14] text-sm font-bold shadow-[3px_3px_0_0_#0a0a14] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0_0_#0a0a14] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 disabled:pointer-events-none disabled:opacity-50 cursor-pointer dark:border-amber-300 dark:shadow-[3px_3px_0_0_#fbbf24] dark:hover:shadow-[5px_5px_0_0_#fbbf24]",
  {
    variants: {
      variant: {
        default: "bg-violet-600 text-white hover:bg-violet-500",
        gold: "bg-yellow-300 text-[#0a0a14] hover:bg-yellow-200",
        secondary: "bg-subtle text-heading hover:bg-surface",
        outline: "bg-surface text-heading hover:bg-subtle",
        ghost:
          "border-transparent shadow-none text-body hover:bg-subtle hover:text-heading hover:shadow-none hover:translate-x-0 hover:translate-y-0 dark:border-transparent dark:shadow-none dark:hover:shadow-none",
        destructive: "bg-red-500 text-white hover:bg-red-400",
        success: "bg-emerald-400 text-[#0a0a14] hover:bg-emerald-300",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "h-8 px-3.5 text-xs",
        lg: "h-12 px-7 text-base",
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
