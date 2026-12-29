"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

/**
 * Corporate segmented theme switch — clearly highlights active mode.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const current = mounted ? theme : "dark";

  const base =
    "inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all cursor-pointer";

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-hairline bg-subtle p-0.5",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-pressed={current === "light"}
        title="Light mode"
        className={cn(
          base,
          current === "light"
            ? "bg-surface text-royal shadow-[0_1px_3px_rgba(10,16,48,0.15)]"
            : "text-muted hover:text-heading"
        )}
      >
        <Sun className="h-3.5 w-3.5" />
        <span className="sr-only">Light</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-pressed={current === "dark"}
        title="Dark mode"
        className={cn(
          base,
          current === "dark"
            ? "bg-white/10 text-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            : "text-muted hover:text-heading"
        )}
      >
        <Moon className="h-3.5 w-3.5" />
        <span className="sr-only">Dark</span>
      </button>
    </div>
  );
}
