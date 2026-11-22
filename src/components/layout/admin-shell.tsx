"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Coins,
  FileSpreadsheet,
  FolderTree,
  GitBranch,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  QrCode,
  Settings,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/layout/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export interface AdminUserSummary {
  userId: string;
  email: string;
  fullName: string;
  primaryRole: string;
  roles: string[];
}

const ADMIN_NAV = [
  { href: "/admin", label: "Admin Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users & RBAC", icon: Users },
  { href: "/admin/bep20-deposits", label: "BEP-20 Auto-Deposits", icon: ArrowDownToLine },
  { href: "/admin/crypto-payments", label: "Crypto Payments", icon: QrCode },
  { href: "/admin/networks", label: "Network Management", icon: Network },
  { href: "/admin/deposits", label: "Legacy Deposits", icon: ArrowDownToLine },
  { href: "/admin/withdrawals", label: "Withdrawals", icon: ArrowUpFromLine },
  { href: "/admin/investments", label: "Investments", icon: TrendingUp },
  { href: "/admin/referrals", label: "Referral Governance", icon: GitBranch },
  { href: "/admin/referrals/hierarchy", label: "Complete Hierarchy", icon: FolderTree },
  { href: "/admin/referrals/commissions", label: "Commission Management", icon: Coins },
  { href: "/admin/financial", label: "Financial & Ledger", icon: Landmark },
  { href: "/admin/reports", label: "Reports & Exports", icon: FileSpreadsheet },
  { href: "/admin/settings", label: "Settings & Audit", icon: Settings },
];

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

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-5">
        <div className="px-1">
          <BrandMark subtitle="Governance Console" />
        </div>

        <nav className="space-y-1">
          {ADMIN_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-all",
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

        <div className="border-t border-hairline pt-3">
          <Link
            href="/dashboard"
            prefetch={false}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-subtle hover:text-heading"
          >
            <ArrowLeft className="h-4 w-4" />
            Switch to Client Portal
          </Link>
        </div>
      </div>

      <div className="space-y-3 border-t border-hairline pt-4">
        <div className="rounded-xl border border-hairline bg-subtle/75 p-3">
          <p className="truncate text-xs font-semibold text-heading">{user.fullName}</p>
          <p className="truncate text-[11px] text-muted">{user.email}</p>
          <div className="mt-2 flex items-center gap-1.5">
            <Badge variant="default" className="uppercase">
              <Activity className="h-3 w-3" /> {user.primaryRole.replace(/_/g, " ")}
            </Badge>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start rounded-xl"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-heading">
      <aside className="hidden w-64 shrink-0 border-r border-hairline bg-surface p-4 lg:block">
        {sidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-surface/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="cursor-pointer rounded-xl border border-hairline bg-surface p-2 text-body hover:bg-subtle lg:hidden"
              aria-label="Toggle Admin Navigation"
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/admin" className="lg:hidden">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={28}
                height={28}
                className="h-7 w-7 rounded-lg border border-hairline bg-surface p-0.5 object-contain"
              />
            </Link>
            <span className="hidden text-xs font-medium tracking-wide text-muted sm:inline">
              Royalty 7 · Governance &amp; Treasury Controls
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Badge variant="default" className="hidden uppercase sm:inline-flex">
              {user.primaryRole.replace(/_/g, " ")}
            </Badge>
            <ThemeToggle />
          </div>
        </header>

        {open && (
          <div className="border-b border-hairline bg-surface p-4 lg:hidden">
            {sidebar}
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
