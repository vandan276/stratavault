"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  ChevronRight,
  Coins,
  FileSpreadsheet,
  FolderTree,
  GitBranch,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Network,
  QrCode,
  Settings,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export interface AdminUserSummary {
  userId: string;
  email: string;
  fullName: string;
  primaryRole: string;
  roles: string[];
}

interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  superAdminOnly?: boolean;
}

const ADMIN_NAV_GROUPS: { title: string; items: AdminNavItem[] }[] = [
  {
    title: "Control",
    items: [
      { href: "/admin", label: "Admin Overview", icon: LayoutDashboard },
      { href: "/admin/users", label: "Users & RBAC", icon: Users },
    ],
  },
  {
    title: "Treasury",
    items: [
      { href: "/admin/bep20-deposits", label: "BEP-20 Auto-Deposits", icon: ArrowDownToLine },
      { href: "/admin/crypto-payments", label: "Crypto Payments", icon: QrCode },
      { href: "/admin/networks", label: "Network Management", icon: Network },
      { href: "/admin/deposits", label: "Legacy Deposits", icon: ArrowDownToLine },
      { href: "/admin/withdrawals", label: "Withdrawals", icon: ArrowUpFromLine },
      {
        href: "/admin/user-payouts",
        label: "User Payouts",
        icon: HandCoins,
        superAdminOnly: true,
      },
      { href: "/admin/investments", label: "Investments", icon: TrendingUp },
    ],
  },
  {
    title: "Referrals",
    items: [
      { href: "/admin/referrals", label: "Referral Governance", icon: GitBranch },
      { href: "/admin/referrals/hierarchy", label: "Complete Hierarchy", icon: FolderTree },
      { href: "/admin/referrals/commissions", label: "Commission Management", icon: Coins },
    ],
  },
  {
    title: "Finance & audit",
    items: [
      { href: "/admin/financial", label: "Financial & Ledger", icon: Landmark },
      { href: "/admin/reports", label: "Reports & Exports", icon: FileSpreadsheet },
      { href: "/admin/settings", label: "Settings & Audit", icon: Settings },
    ],
  },
];

const ALL_ITEMS = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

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

export function AdminShell({
  user,
  children,
}: {
  user: AdminUserSummary;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
    setOpen(false);
  }, [pathname]);

  const current = ALL_ITEMS.find((i) => i.href === pathname) ?? ALL_ITEMS[0];
  const isSuperAdmin = user.roles.includes("super_admin");
  const roleLabel = user.primaryRole.replace(/_/g, " ");

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-2 pb-6">
        <BrandMark subtitle="Governance Console" />
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto pr-1">
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 font-mono-tabular text-[10px] font-medium uppercase tracking-[0.18em] text-muted/80">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.filter((i) => !i.superAdminOnly || isSuperAdmin).map((item) => {
                const active = pathname === item.href;
                const isPending = pendingHref === item.href && !active;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      setOpen(false);
                      if (!active) setPendingHref(item.href);
                    }}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-all",
                      active
                        ? "bg-subtle text-heading shadow-[inset_0_1px_0_var(--sv-card-highlight)] dark:bg-white/[0.05]"
                        : "text-body hover:bg-subtle/70 hover:text-heading dark:hover:bg-white/[0.03]"
                    )}
                  >
                    {active && (
                      <span className="absolute top-1/2 -left-px h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-royal dark:bg-gold" />
                    )}
                    {isPending ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-royal dark:text-gold" />
                    ) : (
                      <item.icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          active ? "text-royal dark:text-gold" : "text-muted group-hover:text-heading"
                        )}
                      />
                    )}
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        <Link
          href="/dashboard"
          prefetch={false}
          className="flex items-center gap-2 rounded-xl border border-dashed border-hairline-strong px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" />
          Switch to Client Portal
        </Link>
      </nav>

      <div className="mt-4 rounded-2xl border border-hairline bg-subtle/60 p-3 dark:bg-white/[0.03]">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-light to-gold-deep text-xs font-semibold text-on-gold ring-2 ring-royal/30">
            {initials(user.fullName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-heading">{user.fullName}</p>
            <p className="truncate text-[11px] capitalize text-muted">{roleLabel}</p>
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
      <aside className="sticky top-0 z-40 hidden h-screen w-[272px] shrink-0 border-r border-hairline bg-surface px-3 py-5 lg:block dark:bg-navy-950">
        {sidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="lux-glass sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline px-4 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="cursor-pointer rounded-xl border border-hairline bg-surface p-2 text-body hover:bg-subtle lg:hidden"
              aria-label="Toggle admin navigation"
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/admin" className="lg:hidden">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </Link>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-muted sm:inline">Governance</span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-muted sm:inline" />
              <span className="truncate font-medium text-heading">{current?.label}</span>
            </nav>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-gold-deep/25 bg-gold-soft px-3 py-1 font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-on-gold sm:inline-flex dark:border-gold/30 dark:bg-gold/10 dark:text-gold-light">
              {roleLabel}
            </span>
            <ThemeToggle />
          </div>
        </header>

        {open && (
          <div className="border-b border-hairline bg-surface p-4 lg:hidden dark:bg-navy-950">
            {sidebar}
          </div>
        )}

        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
