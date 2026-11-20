"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const SPLASH_KEY = "royalty7-splash-seen-v1";

export function SplashScreen() {
  const [phase, setPhase] = useState<"hidden" | "visible" | "fading">("hidden");

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_KEY)) {
        return;
      }
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // Proceed even if storage is unavailable
    }

    const startId = requestAnimationFrame(() => setPhase("visible"));
    const fadeTimer = setTimeout(() => setPhase("fading"), 1350);
    const hideTimer = setTimeout(() => setPhase("hidden"), 1850);

    return () => {
      cancelAnimationFrame(startId);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-label="Loading Royalty 7"
      onClick={() => setPhase("hidden")}
      className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-white transition-all duration-500 dark:bg-[#040814] ${
        phase === "fading" ? "pointer-events-none scale-[1.02] opacity-0" : "opacity-100"
      }`}
    >
      {/* Royal radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(640px circle at 50% 42%, rgba(79, 70, 229, 0.28), transparent 65%), radial-gradient(380px circle at 50% 52%, rgba(245, 158, 11, 0.14), transparent 70%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-6 px-6 text-center">
        <div className="r7-splash-pop relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-full bg-gradient-to-tr from-indigo-500/20 via-amber-400/15 to-blue-500/20 blur-2xl"
          />
          <Image
            src="/royalty7-logo.png"
            alt="Royalty 7 — Invest • Earn • Grow"
            width={1006}
            height={759}
            priority
            className="relative block h-44 w-auto object-contain drop-shadow-[0_14px_30px_rgba(37,99,235,0.2)] sm:h-56 dark:hidden"
          />
          <Image
            src="/royalty7-logo-light.png"
            alt=""
            aria-hidden="true"
            width={1006}
            height={759}
            priority
            className="relative hidden h-44 w-auto object-contain drop-shadow-[0_14px_40px_rgba(37,99,235,0.35)] sm:h-56 dark:block"
          />
        </div>

        <div className="w-48 overflow-hidden rounded-full bg-slate-200 p-0.5 sm:w-56 dark:bg-white/10">
          <div className="r7-splash-bar h-1 rounded-full bg-gradient-to-r from-indigo-500 via-amber-400 to-blue-500" />
        </div>

        <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-slate-500 dark:text-slate-400">
          Invest • Earn • Grow · Tap to continue
        </p>
      </div>
    </div>
  );
}
