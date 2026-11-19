"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, Rocket, X } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/products", label: "Plans" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/referral-programme", label: "Refer & Earn" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[#0a0a14] bg-white/90 backdrop-blur-xl dark:border-amber-400/60 dark:bg-[#05060f]/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/">
          <BrandMark subtitle="Invest • Earn • Grow" />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-bold transition-all",
                pathname === item.href
                  ? "bg-yellow-300 text-[#0a0a14] ring-2 ring-[#0a0a14]"
                  : "text-body hover:bg-subtle hover:text-heading"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <ThemeToggle />
          <Link href="/login" className="px-3 text-sm font-bold text-heading hover:underline">
            Sign In
          </Link>
          <Link href="/register" className="meme-btn meme-btn-yellow !py-2 !px-5 !text-sm">
            <Rocket className="h-4 w-4" /> Join Now
          </Link>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-full border-2 border-[#0a0a14] bg-yellow-300 p-2 text-[#0a0a14] cursor-pointer"
            aria-label="Toggle Menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t-2 border-[#0a0a14] bg-white px-4 py-4 dark:border-amber-400/60 dark:bg-[#05060f] lg:hidden">
          <div className="flex flex-col space-y-1.5">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "rounded-full px-4 py-2.5 text-sm font-bold",
                  pathname === item.href
                    ? "bg-yellow-300 text-[#0a0a14]"
                    : "text-body hover:bg-subtle"
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="flex gap-2.5 pt-3">
              <Link href="/login" className="meme-btn meme-btn-white flex-1 justify-center !py-2.5">
                Sign In
              </Link>
              <Link href="/register" className="meme-btn meme-btn-yellow flex-1 justify-center !py-2.5">
                Join Now
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
