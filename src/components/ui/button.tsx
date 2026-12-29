import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal/50 dark:focus-visible:ring-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "lux-shine bg-ink text-gold-light shadow-[0_1px_2px_rgba(0,0,0,0.2),0_8px_20px_-8px_rgba(10,16,48,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-ink-2 active:scale-[0.98] dark:bg-gold dark:text-on-gold dark:shadow-[0_0_0_1px_rgba(227,185,85,0.4),0_8px_28px_-6px_rgba(227,185,85,0.45),inset_0_1px_0_rgba(255,255,255,0.5)] dark:hover:bg-gold-bright dark:hover:shadow-[0_0_0_1px_rgba(240,205,115,0.6),0_10px_36px_-6px_rgba(227,185,85,0.6),inset_0_1px_0_rgba(255,255,255,0.5)]",
        gold:
          "lux-shine bg-gold text-on-gold shadow-[0_8px_28px_-6px_rgba(227,185,85,0.45),inset_0_1px_0_rgba(255,255,255,0.5)] hover:bg-gold-bright active:scale-[0.98]",
        secondary:
          "border border-hairline bg-subtle text-heading hover:bg-subtle/80 hover:border-royal/30 dark:hover:border-gold/35",
        outline:
          "border border-hairline bg-surface/70 text-heading shadow-[inset_0_1px_0_var(--sv-card-highlight)] backdrop-blur-md hover:bg-subtle hover:border-royal/35 active:scale-[0.98] dark:bg-white/[0.03] dark:hover:bg-white/[0.06] dark:hover:border-white/20",
        ghost:
          "text-body hover:bg-subtle hover:text-heading",
        destructive:
          "bg-red-600 text-white shadow-xs hover:bg-red-700 dark:bg-red-600/90 dark:hover:bg-red-500",
        success:
          "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 dark:bg-emerald-500 dark:text-navy-950 dark:hover:bg-emerald-400",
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
