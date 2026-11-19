"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

/**
 * Two-option switch: the highlighted side is ALWAYS the mode you are currently in.
 * Click "Light" to go light, click "Dark" to go dark — no guessing.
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
    "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold transition-all cursor-pointer";

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border-2 border-[#0a0a14] bg-white p-0.5 dark:border-amber-400/60 dark:bg-[#0d0f1f]",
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
            ? "bg-yellow-300 text-[#0a0a14]"
            : "text-slate-400 hover:text-slate-200"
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
            ? "bg-violet-600 text-white"
            : "text-slate-500 hover:text-slate-900"
        )}
      >
        <Moon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Dark</span>
      </button>
    </div>
  );
}
