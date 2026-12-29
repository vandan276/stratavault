"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  ChevronRight,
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

const USER_NAV_GROUPS = [
  {
    title: "Overview",
    items: [{ href: "/dashboard", label: "Overview", icon: LayoutDashboard }],
  },
  {
    title: "Money",
    items: [
      { href: "/dashboard/wallet", label: "My Wallets", icon: Wallet },
      { href: "/dashboard/deposit", label: "Deposit USDT", icon: ArrowDownToLine },
      { href: "/dashboard/deposit-history", label: "Deposit History", icon: ReceiptText },
      { href: "/dashboard/withdraw", label: "Withdraw USDT", icon: ArrowUpFromLine },
    ],
  },
  {
    title: "Invest & network",
    items: [
      { href: "/dashboard/investments", label: "Investment Plans", icon: TrendingUp },
      { href: "/dashboard/referrals", label: "Referral & Matching", icon: Users },
      { href: "/dashboard/hierarchy", label: "Team Hierarchy", icon: FolderTree },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/dashboard/transactions", label: "Activity Ledger", icon: History },
      { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
      { href: "/dashboard/profile", label: "Account Settings", icon: UserCog },
    ],
  },
];

const ALL_ITEMS = USER_NAV_GROUPS.flatMap((g) => g.items);

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "R7"
  );
}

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

  const current = ALL_ITEMS.find((i) => i.href === pathname) ?? ALL_ITEMS[0];

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navContent = (
    <div className="flex h-full flex-col">
      <Link href="/" className="block px-2 pb-6">
        <BrandMark subtitle="Client Portal" />
      </Link>

      <nav className="flex-1 space-y-6 overflow-y-auto pr-1">
        {USER_NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 font-mono-tabular text-[10px] font-medium uppercase tracking-[0.18em] text-muted/80">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-all",
                      active
                        ? "bg-subtle text-heading shadow-[inset_0_1px_0_var(--sv-card-highlight)] dark:bg-white/[0.05]"
                        : "text-body hover:bg-subtle/70 hover:text-heading dark:hover:bg-white/[0.03]"
                    )}
                  >
                    {active && (
                      <span className="absolute top-1/2 -left-px h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-royal dark:bg-gold" />
                    )}
                    <item.icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        active ? "text-royal dark:text-gold" : "text-muted group-hover:text-heading"
                      )}
                    />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {isAdmin && (
          <Link
            href="/admin"
            prefetch={false}
            className="flex items-center gap-3 rounded-xl border border-royal/20 bg-royal-soft px-3 py-2.5 text-[13px] font-semibold text-royal-deep transition-colors hover:border-royal/40 dark:border-gold/25 dark:bg-gold/[0.07] dark:text-gold-light dark:hover:bg-gold/[0.12]"
          >
            <Shield className="h-4 w-4" />
            Super Admin Console
            <ChevronRight className="ml-auto h-4 w-4 opacity-60" />
          </Link>
        )}
      </nav>

      <div className="mt-4 rounded-2xl border border-hairline bg-subtle/60 p-3 dark:bg-white/[0.03]">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-royal to-royal-deep text-xs font-semibold text-white ring-2 ring-gold/40">
            {initials(user.fullName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-heading">{user.fullName}</p>
            <p className="truncate text-[11px] text-muted">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-heading dark:hover:bg-white/[0.06]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-heading">
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 border-r border-hairline bg-surface px-3 py-5 lg:block dark:bg-navy-950">
        {navContent}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="lux-glass sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline px-4 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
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
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </Link>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-muted sm:inline">Client Portal</span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-muted sm:inline" />
              <span className="truncate font-medium text-heading">{current?.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-hairline bg-surface/70 px-3 py-1 font-mono-tabular text-[11px] font-medium text-body md:inline-flex dark:bg-white/[0.03]">
              <span className="lux-live h-1.5 w-1.5 rounded-full bg-emerald-500 text-emerald-500" />
              BEP-20 live
            </span>
            <Link
              href="/dashboard/notifications"
              prefetch={false}
              aria-label="Notifications"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface/70 text-body transition-colors hover:text-heading dark:bg-white/[0.03]"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <ThemeToggle />
          </div>
        </header>

        {mobileOpen && (
          <div className="border-b border-hairline bg-surface p-4 lg:hidden dark:bg-navy-950">
            {navContent}
          </div>
        )}

        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
