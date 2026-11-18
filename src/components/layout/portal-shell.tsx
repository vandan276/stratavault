"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Shield,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export interface PortalUserSummary {
  userId: string;
  email: string;
  fullName: string;
  kycStatus: string;
  mfaEnabled: boolean;
  emailVerified: boolean;
  roles: string[];
}

const USER_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/wallet", label: "Wallet & Ledger", icon: Wallet },
  { href: "/dashboard/deposit", label: "Deposit USDT", icon: ArrowDownToLine },
  { href: "/dashboard/deposit-history", label: "Deposit History", icon: ReceiptText },
  { href: "/dashboard/withdraw", label: "Withdraw USDT", icon: ArrowUpFromLine },
  { href: "/dashboard/investments", label: "Investments", icon: TrendingUp },
  { href: "/dashboard/referrals", label: "Referrals", icon: Users },
  { href: "/dashboard/transactions", label: "All Transactions", icon: History },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/profile", label: "Profile & Security", icon: UserCog },
];

export function PortalShell({
  user,
  children,
}: {
  user: PortalUserSummary;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = user.roles.some((r) =>
    ["super_admin", "finance_admin", "compliance_officer", "support_admin", "auditor"].includes(r)
  );

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <Link href="/" className="block px-2">
          <BrandMark subtitle="Client Portal" />
        </Link>

        <nav className="space-y-1">
          {USER_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-gradient-to-r from-indigo-600/12 via-blue-600/8 to-transparent text-indigo-700 border border-indigo-600/25 shadow-xs dark:from-indigo-500/20 dark:to-transparent dark:text-indigo-200 dark:border-amber-400/25"
                    : "text-body hover:bg-subtle hover:text-heading"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {isAdmin && (
          <div className="border-t border-hairline pt-4">
            <Link
              href="/admin"
              prefetch={false}
              className="flex items-center gap-3 rounded-xl border border-indigo-600/25 bg-indigo-50 px-3 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
            >
              <Shield className="h-4 w-4" />
              Super Admin Console
            </Link>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-hairline pt-4">
        <div className="rounded-xl border border-hairline bg-subtle/70 p-3">
          <p className="truncate text-xs font-semibold text-heading">{user.fullName}</p>
          <p className="truncate text-[11px] text-muted">{user.email}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-heading">
      <aside className="hidden w-64 shrink-0 border-r border-hairline bg-surface p-4 lg:block">
        {navContent}
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-surface/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="rounded-lg border border-hairline bg-surface p-1.5 text-body hover:bg-subtle lg:hidden cursor-pointer"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link href="/dashboard" className="lg:hidden">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={28}
                height={28}
                className="h-7 w-7 rounded-lg border border-indigo-500/20 bg-white/95 p-0.5 object-contain dark:bg-slate-900/95"
              />
            </Link>
            <span className="hidden text-xs font-medium text-muted sm:inline">
              Royalty 7 · Dual-Wallet &amp; Verified USDT Double-Entry Ledger
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
          </div>
        </header>

        {mobileOpen && (
          <div className="border-b border-hairline bg-surface p-4 lg:hidden">
            {navContent}
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
