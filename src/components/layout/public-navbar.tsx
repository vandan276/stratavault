"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/products", label: "Plans" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/referral-programme", label: "Referral program" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div
        className={cn(
          "mx-auto flex h-16 max-w-7xl items-center justify-between rounded-2xl border px-3 transition-all duration-300 sm:px-4",
          scrolled || open
            ? "lux-glass border-hairline shadow-[0_12px_40px_-16px_rgba(10,16,48,0.35)]"
            : "border-transparent"
        )}
      >
        <Link href="/" className="shrink-0" aria-label="Royalty 7 home">
          <BrandMark subtitle="Capital & Digital Assets" />
        </Link>

        <nav className="hidden items-center gap-1 xl:flex" aria-label="Main navigation">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                  active ? "text-heading" : "text-muted hover:text-heading"
                )}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-3.5 -bottom-0.5 h-px bg-gradient-to-r from-transparent via-royal to-transparent dark:via-gold" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 xl:flex">
          <ThemeToggle />
          <Link
            href="/login"
            className="whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium text-heading transition-colors hover:bg-subtle"
          >
            Sign in
          </Link>
          <Button size="sm" className="h-9 px-4 text-[13px]" asChild>
            <Link href="/register">
              Open account <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <div className="flex items-center gap-2 xl:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface/70 text-heading transition-colors hover:bg-subtle"
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="lux-glass mx-auto mt-2 max-w-7xl rounded-2xl border border-hairline p-3 shadow-[0_24px_60px_-20px_rgba(10,16,48,0.45)] xl:hidden">
          <div className="flex flex-col">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "rounded-xl px-4 py-3 text-[15px] font-medium transition-colors",
                    active ? "bg-subtle text-heading" : "text-body hover:bg-subtle hover:text-heading"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-hairline pt-3">
              <Button variant="outline" asChild>
                <Link href="/login" onClick={() => setOpen(false)}>
                  Sign in
                </Link>
              </Button>
              <Button asChild>
                <Link href="/register" onClick={() => setOpen(false)}>
                  Open account
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
