"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const SPLASH_KEY = "royalty7-splash-seen-v2";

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
    const fadeTimer = setTimeout(() => setPhase("fading"), 1200);
    const hideTimer = setTimeout(() => setPhase("hidden"), 1650);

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
      className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#f5f8f1] transition-all duration-500 dark:bg-[#080e05] ${
        phase === "fading" ? "pointer-events-none scale-[1.01] opacity-0" : "opacity-100"
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(620px circle at 50% 42%, rgba(184, 242, 44, 0.22), transparent 65%), radial-gradient(400px circle at 50% 56%, rgba(22, 101, 52, 0.16), transparent 70%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-6 px-6 text-center">
        <div className="r7-splash-pop relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-full bg-[#b8f22c]/20 blur-2xl"
          />
          <Image
            src="/royalty7-logo.png"
            alt="Royalty 7 — Capital & Digital Assets"
            width={1006}
            height={759}
            priority
            className="relative block h-40 w-auto object-contain sm:h-48 dark:hidden"
          />
          <Image
            src="/royalty7-logo-light.png"
            alt=""
            aria-hidden="true"
            width={1006}
            height={759}
            priority
            className="relative hidden h-40 w-auto object-contain sm:h-48 dark:block"
          />
        </div>

        <div className="w-48 overflow-hidden rounded-full bg-hairline p-0.5 sm:w-56">
          <div className="r7-splash-bar h-1.5 rounded-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-muted">
          Royalty 7 · Institutional USDT Platform
        </p>
      </div>
    </div>
  );
}
