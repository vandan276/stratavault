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
    "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-all cursor-pointer";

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
            ? "bg-[#0d2b14] text-[#d5fa69] shadow-xs"
            : "text-muted hover:text-heading"
        )}
      >
        <Sun className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Light</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-pressed={current === "dark"}
        title="Dark mode"
        className={cn(
          base,
          current === "dark"
            ? "bg-[#b8f22c] text-[#091a07] shadow-xs"
            : "text-muted hover:text-heading"
        )}
      >
        <Moon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Dark</span>
      </button>
    </div>
  );
}
