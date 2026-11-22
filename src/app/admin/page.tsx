import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Clock,
  Landmark,
  Scale,
  TrendingUp,
  Users,
} from "lucide-react";
import { getAdminOverviewMetrics } from "@/lib/data/admin-queries";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const { cards, recentAdminActions } = await getAdminOverviewMetrics();

  const kpis = [
    { label: "Total Registered Users", val: String(cards.totalRegisteredUsers), icon: Users },
    {
      label: "Total Deposits",
      val: `${cards.totalDeposits} USDT`,
      icon: ArrowDownToLine,
      cls: "text-[#166534] dark:text-[#b8f22c]",
    },
    {
      label: "Total Withdrawals",
      val: `${cards.totalWithdrawals} USDT`,
      icon: ArrowUpFromLine,
      cls: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Pending Withdrawals",
      val: String(cards.pendingWithdrawals),
      icon: Clock,
      cls: "text-amber-700 dark:text-amber-300",
    },
    {
      label: "Active Positions",
      val: `${cards.activeInvestmentPositions} (${cards.activeInvestmentValue} USDT)`,
      icon: TrendingUp,
    },
    {
      label: "Outstanding Liabilities",
      val: `${cards.outstandingFinancialObligations} USDT`,
      icon: Landmark,
      cls: "text-heading",
    },
    { label: "Pending Transactions", val: String(cards.pendingTransactions), icon: Scale },
    { label: "Referral Rewards", val: `${cards.referralRewards} USDT`, icon: Award },
    {
      label: "Platform Fee Revenue",
      val: `${cards.platformRevenue} USDT`,
      icon: Landmark,
      cls: "text-[#166534] dark:text-[#b8f22c]",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="paynx-obsidian-card flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#b8f22c]/25 bg-[#15240e] p-1.5 sm:flex">
            <Image
              src="/royalty7-mark.png"
              alt="Royalty 7"
              width={44}
              height={44}
              className="h-9 w-9 object-contain"
            />
          </div>
          <div>
            <span className="inline-flex items-center rounded-full bg-[#b8f22c]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#c8fa4e]">
              Super Admin Governance
            </span>
            <h1 className="font-display mt-1 text-2xl font-bold text-white">
              Treasury &amp; Operations Overview
            </h1>
            <p className="text-sm text-[#9cb48e]">
              Real-time platform obligations, settlement queues, and immutable administrative audit log.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" variant="gold" asChild>
            <Link href="/admin/financial">Run Ledger Reconciliation</Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-[#b8f22c]/30 bg-transparent text-[#f2f8ea] hover:bg-[#1a2c12]"
            asChild
          >
            <Link href="/admin/reports">Export Reports</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="fintech-card-hover">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                {k.label}
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-subtle">
                <k.icon className={`h-4 w-4 ${k.cls ?? "text-[#166534] dark:text-[#b8f22c]"}`} />
              </div>
            </CardHeader>
            <CardContent>
              <p className={`font-mono-tabular text-lg font-bold ${k.cls ?? "text-heading"}`}>
                {k.val}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Administrative Actions</CardTitle>
          <CardDescription>
            Every governance &amp; compliance mutation is permanently logged
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentAdminActions.length === 0 ? (
            <p className="text-sm text-muted">No administrative actions recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admin</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentAdminActions.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs font-medium text-heading">
                      {a.admin_email}
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {a.action_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {a.target_type}:{a.target_id.slice(0, 8)}
                    </TableCell>
                    <TableCell className="text-xs text-body">{a.reason ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(a.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
