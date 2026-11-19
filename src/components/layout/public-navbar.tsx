"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/products", label: "Investment Plans" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/referral-programme", label: "Refer & Earn" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-indigo-400/20 bg-[#060c22]/90 text-white shadow-lg shadow-slate-950/25 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/">
          <BrandMark subtitle="Invest • Earn • Grow" inverted />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                pathname === item.href
                  ? "bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30"
                  : "text-slate-200 hover:bg-white/10 hover:text-white"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <ThemeToggle className="border-white/20 bg-white/10 text-slate-100 hover:bg-white/20 hover:text-white" />
          <Button
            variant="ghost"
            className="text-slate-200 hover:bg-white/10 hover:text-white"
            asChild
          >
            <Link href="/login">Sign In</Link>
          </Button>
          <Button variant="gold" asChild>
            <Link href="/register">Get Started Free</Link>
          </Button>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle className="border-white/20 bg-white/10 text-slate-100 hover:bg-white/20 hover:text-white" />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-lg border border-white/15 bg-white/10 p-2 text-white hover:bg-white/15 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-[#060c22] px-4 py-4 text-white lg:hidden">
          <div className="flex flex-col space-y-1.5">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "rounded-lg px-3 py-2.5 text-sm font-medium",
                  pathname === item.href
                    ? "bg-amber-400/15 text-amber-300"
                    : "text-slate-200 hover:bg-white/10 hover:text-white"
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="flex gap-2.5 pt-3 border-t border-white/10">
              <Button
                variant="outline"
                className="flex-1 border-white/25 bg-white/10 text-white hover:bg-white/20"
                asChild
              >
                <Link href="/login">Sign In</Link>
              </Button>
              <Button variant="gold" className="flex-1" asChild>
                <Link href="/register">Get Started</Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
