"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  FolderTree,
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
  { href: "/dashboard/wallet", label: "My Wallets", icon: Wallet },
  { href: "/dashboard/deposit", label: "Deposit USDT", icon: ArrowDownToLine },
  { href: "/dashboard/deposit-history", label: "Deposit History", icon: ReceiptText },
  { href: "/dashboard/withdraw", label: "Withdraw USDT", icon: ArrowUpFromLine },
  { href: "/dashboard/investments", label: "Investment Plans", icon: TrendingUp },
  { href: "/dashboard/referrals", label: "Referral & Matching", icon: Users },
  { href: "/dashboard/hierarchy", label: "Team Hierarchy", icon: FolderTree },
  { href: "/dashboard/transactions", label: "Activity Ledger", icon: History },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/profile", label: "Account Settings", icon: UserCog },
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
        <Link href="/" className="block px-1">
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
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  active
                    ? "bg-[#0d2b14] text-[#d5fa69] font-semibold shadow-xs dark:bg-[#b8f22c] dark:text-[#091a07]"
                    : "text-body hover:bg-subtle hover:text-heading"
                )}
              >
                <item.icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-[#b8f22c] dark:text-[#091a07]" : "text-muted"
                  )}
                />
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
              className="flex items-center gap-3 rounded-xl border border-[#166534]/25 bg-[#e6f8b5]/60 px-3 py-2.5 text-sm font-semibold text-[#0d3116] transition-colors hover:bg-[#d9f786] dark:border-[#b8f22c]/25 dark:bg-[#b8f22c]/10 dark:text-[#ccf852] dark:hover:bg-[#b8f22c]/20"
            >
              <Shield className="h-4 w-4" />
              Super Admin Console
            </Link>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-hairline pt-4">
        <div className="rounded-xl border border-hairline bg-subtle/75 p-3">
          <p className="truncate text-xs font-semibold text-heading">{user.fullName}</p>
          <p className="truncate text-[11px] text-muted">{user.email}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start rounded-xl"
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

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-surface/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="cursor-pointer rounded-xl border border-hairline bg-surface p-2 text-body hover:bg-subtle lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/dashboard" className="lg:hidden">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={28}
                height={28}
                className="h-7 w-7 rounded-lg border border-hairline bg-surface p-0.5 object-contain"
              />
            </Link>
            <span className="hidden text-xs font-medium tracking-wide text-muted sm:inline">
              Royalty 7 · Client Capital Portal
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-full border border-hairline bg-subtle px-3 py-1 font-mono-tabular text-[11px] font-semibold text-body md:inline-flex">
              BEP-20 Live
            </span>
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
