"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/products", label: "Investment Plans" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/referral-programme", label: "Referral Program" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0">
          <BrandMark subtitle="Capital & Digital Assets" />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-medium transition-all",
                  active
                    ? "bg-[#d9f786] text-[#0a2310] font-semibold dark:bg-[#b8f22c] dark:text-[#091a07]"
                    : "text-body hover:bg-subtle hover:text-heading"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <ThemeToggle />
          <Link
            href="/login"
            className="rounded-full px-3.5 py-2 text-sm font-semibold text-heading transition-colors hover:bg-subtle"
          >
            Sign In
          </Link>
          <Button size="sm" className="h-9 px-4" asChild>
            <Link href="/register">
              Open Account <ArrowUpRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface text-heading transition-colors hover:bg-subtle"
            aria-label="Toggle Menu"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-hairline bg-surface px-4 py-4 shadow-lg lg:hidden">
          <div className="flex flex-col space-y-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "rounded-xl px-4 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#d9f786] text-[#0a2310] font-semibold dark:bg-[#b8f22c] dark:text-[#091a07]"
                      : "text-body hover:bg-subtle hover:text-heading"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="flex gap-2.5 pt-3">
              <Button variant="outline" className="flex-1" asChild>
                <Link href="/login" onClick={() => setOpen(false)}>
                  Sign In
                </Link>
              </Button>
              <Button className="flex-1" asChild>
                <Link href="/register" onClick={() => setOpen(false)}>
                  Open Account
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
