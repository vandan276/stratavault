import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84cc16]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#0d2b14] text-[#e2fb8a] shadow-xs hover:bg-[#143d1d] active:scale-[0.99] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]",
        gold:
          "bg-[#b8f22c] text-[#091a07] shadow-xs hover:bg-[#c8fa4e] active:scale-[0.99]",
        secondary:
          "border border-hairline bg-subtle text-heading hover:bg-subtle/80 hover:border-[#166534]/30 dark:hover:border-[#b8f22c]/35",
        outline:
          "border border-hairline bg-surface text-heading hover:bg-subtle hover:border-[#166534]/35 dark:hover:border-[#b8f22c]/35",
        ghost:
          "text-body hover:bg-subtle hover:text-heading",
        destructive:
          "bg-red-600 text-white shadow-xs hover:bg-red-700 dark:bg-red-600/90 dark:hover:bg-red-500",
        success:
          "bg-[#15803d] text-white shadow-xs hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#06180c] dark:hover:bg-emerald-400",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "h-8 px-3.5 text-xs",
        lg: "h-12 px-7 text-sm sm:text-base",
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
