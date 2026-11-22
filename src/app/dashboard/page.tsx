import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Clock,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { getCurrentSession } from "@/lib/auth/session";
import { getUserDashboardData } from "@/lib/data/user-dashboard";
import { getUserReferralDashboard } from "@/lib/referrals/service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DepositWithdrawalChart,
  InvestmentDistributionChart,
} from "@/components/charts/financial-charts";
import { formatUsdt } from "@/lib/math/decimal";
import { formatUtcDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardOverviewPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const [dashboard, referral] = await Promise.all([
    getUserDashboardData(session.userId, session.primaryRole),
    getUserReferralDashboard(session.userId),
  ]);

  const primaryCards = [
    {
      label: "Available Wallet Balance",
      value: `${dashboard.metrics.availableWalletBalance} USDT`,
      icon: Wallet,
      accent: "text-[#166534] dark:text-[#b8f22c]",
    },
    {
      label: "Total Deposits",
      value: `${dashboard.metrics.totalDeposits} USDT`,
      icon: ArrowDownToLine,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Total Withdrawals",
      value: `${dashboard.metrics.totalWithdrawals} USDT`,
      icon: ArrowUpFromLine,
      accent: "text-[#166534] dark:text-[#b8f22c]",
    },
    {
      label: "Active Investment Value",
      value: `${dashboard.metrics.activeInvestmentValue} USDT`,
      icon: TrendingUp,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
  ];

  const secondaryCards = [
    {
      label: "ROI Wallet Balance",
      value: `${dashboard.metrics.roiWalletBalance} USDT`,
      icon: Award,
      accent: "text-[#166534] dark:text-[#b8f22c]",
    },
    {
      label: "Referral Wallet Balance",
      value: `${dashboard.metrics.referralWalletBalance} USDT`,
      icon: Users,
      accent: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Approved Distributions",
      value: `${dashboard.metrics.approvedDistributions} USDT`,
      icon: Award,
      accent: "text-[#166534] dark:text-[#b8f22c]",
    },
    {
      label: "Pending Transactions",
      value: String(dashboard.metrics.pendingTransactionsCount),
      icon: Clock,
      accent: "text-amber-600 dark:text-amber-400",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Paynx-Inspired Luminous Lime Executive Balance Banner */}
      <div className="paynx-lime-card overflow-hidden rounded-3xl p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#0d2b14] px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#d5fa69]">
                Client Capital Portal
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-[#0d3116]/75">
                {session.fullName}
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0d3116]/75">
                Total Portfolio Balance
              </p>
              <h1 className="font-display font-mono-tabular mt-1 text-3xl font-extrabold tracking-tight text-[#091a07] sm:text-4xl">
                {dashboard.metrics.totalWalletBalance}{" "}
                <span className="text-lg font-bold opacity-75">USDT</span>
              </h1>
            </div>
            <p className="text-xs font-medium text-[#0d3116]/80">
              Live consolidated position across your Main, ROI, and Referral BEP-20 USDT wallets.
            </p>
          </div>

          {/* Signature Paynx Dark Squircle Action Buttons */}
          <div className="grid grid-cols-4 gap-2.5 sm:gap-3 lg:shrink-0">
            {[
              { label: "Deposit", icon: ArrowDownToLine, href: "/dashboard/deposit" },
              { label: "Invest", icon: TrendingUp, href: "/dashboard/investments" },
              { label: "Withdraw", icon: ArrowUpFromLine, href: "/dashboard/withdraw" },
              { label: "Wallets", icon: Wallet, href: "/dashboard/wallet" },
            ].map((action) => (
              <Link
                key={action.label}
                href={action.href}
                className="group flex flex-col items-center gap-1.5 rounded-2xl px-2 py-1.5 transition-transform hover:-translate-y-0.5"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0c1a08] text-[#c8fa4e] shadow-sm transition-colors group-hover:bg-[#152c0e]">
                  <action.icon className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold text-[#091a07]">{action.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Symmetrical 4 + 4 Institutional KPI Grid */}
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryCards.map((m) => (
            <Card key={m.label} className="fintech-card-hover">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {m.label}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-subtle">
                  <m.icon className={`h-4 w-4 ${m.accent}`} />
                </div>
              </CardHeader>
              <CardContent>
                <p className="font-mono-tabular text-xl font-bold text-heading sm:text-2xl">
                  {m.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {secondaryCards.map((m) => (
            <Card key={m.label} className="fintech-card-hover">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {m.label}
                </span>
                <m.icon className={`h-4 w-4 ${m.accent}`} />
              </CardHeader>
              <CardContent>
                <p className="font-mono-tabular text-xl font-semibold text-heading">
                  {m.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Deposit &amp; Withdrawal History (14 Days)</CardTitle>
            <CardDescription>Verified settled USDT flows</CardDescription>
          </CardHeader>
          <CardContent>
            <DepositWithdrawalChart data={dashboard.chartSeries} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Investment &amp; Distribution Performance</CardTitle>
            <CardDescription>Active principal vs approved distributions posted</CardDescription>
          </CardHeader>
          <CardContent>
            <InvestmentDistributionChart data={dashboard.chartSeries} />
          </CardContent>
        </Card>
      </div>

      {/* Wallet, Referral & Account Verification Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="fintech-card-hover">
          <CardHeader>
            <CardTitle>Your USDT Wallets</CardTitle>
            <CardDescription>Live balance breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-hairline pb-2.5">
              <span className="text-muted">Total Account Value</span>
              <span className="font-mono-tabular font-semibold text-heading">
                {dashboard.metrics.totalWalletBalance} USDT
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Main Available</span>
              <span className="font-mono-tabular font-semibold text-[#166534] dark:text-[#b8f22c]">
                {dashboard.metrics.availableWalletBalance} USDT
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Pending Confirmation</span>
              <span className="font-mono-tabular text-amber-700 dark:text-amber-300">
                {dashboard.metrics.pendingBalance} USDT
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Reserved for Withdrawal</span>
              <span className="font-mono-tabular text-body">
                {dashboard.metrics.restrictedBalance} USDT
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Active Invested Amount</span>
              <span className="font-mono-tabular font-medium text-emerald-700 dark:text-emerald-400">
                {dashboard.metrics.activeInvestmentValue} USDT
              </span>
            </div>
            <Button variant="outline" size="sm" className="mt-2 w-full" asChild>
              <Link href="/dashboard/wallet">View My Wallets</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="fintech-card-hover">
          <CardHeader>
            <CardTitle>My Referral Team</CardTitle>
            <CardDescription>
              {referral.programActive
                ? "7-Level Rewards Active"
                : "Share your link & build your team"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Referral Code</span>
              <span className="font-mono-tabular font-bold text-[#166534] dark:text-[#b8f22c]">
                {referral.referralCode}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Direct Referrals (L1)</span>
              <span className="font-mono-tabular text-heading">{referral.directReferrals}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Total 7-Level Team</span>
              <span className="font-mono-tabular text-heading">
                {referral.totalNetworkMembers}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Total Referral Earnings</span>
              <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                {referral.approvedRewardsTotal} USDT
              </span>
            </div>
            <Button variant="outline" size="sm" className="mt-2 w-full" asChild>
              <Link href="/dashboard/referrals">Open Referral Dashboard</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="fintech-card-hover">
          <CardHeader>
            <CardTitle>Account Status</CardTitle>
            <CardDescription>Your Royalty 7 profile details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted">User ID</span>
              <span className="font-mono-tabular text-body">
                {session.userId.slice(0, 8)}...
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Account Status</span>
              <StatusBadge status={session.status} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Jurisdiction ({session.countryCode})</span>
              <StatusBadge status={session.jurisdictionStatus} />
            </div>
            <Button variant="outline" size="sm" className="mt-2 w-full" asChild>
              <Link href="/dashboard/profile">Manage Profile &amp; Security</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Investment & Distribution History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Investment Overview</CardTitle>
              <CardDescription>Active and matured positions</CardDescription>
            </div>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/dashboard/investments">View All</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {dashboard.positions.length === 0 ? (
              <p className="text-sm text-muted">No investment positions recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Principal</TableHead>
                    <TableHead>Maturity</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dashboard.positions.map((pos) => (
                    <TableRow key={pos.id}>
                      <TableCell className="text-xs font-medium text-heading">
                        {pos.product_name}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {formatUsdt(pos.principal_amount)} USDT
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {pos.maturity_at.slice(0, 10)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={pos.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Distribution History</CardTitle>
            <CardDescription>Approved distributions from verified funding pools</CardDescription>
          </CardHeader>
          <CardContent>
            {dashboard.distributions.length === 0 ? (
              <p className="text-sm text-muted">No distributions posted yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Amount</TableHead>
                    <TableHead>Funding Ref</TableHead>
                    <TableHead>Posted</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dashboard.distributions.map((dist) => (
                    <TableRow key={dist.id}>
                      <TableCell className="font-mono-tabular text-xs font-semibold text-[#166534] dark:text-[#b8f22c]">
                        +{formatUsdt(dist.amount)} USDT
                      </TableCell>
                      <TableCell className="text-xs text-body">
                        {dist.funding_source_reference}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(dist.posted_at)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={dist.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Ledger Transactions</CardTitle>
            <CardDescription>Immutable double-entry accounting activity</CardDescription>
          </div>
          <Button size="sm" variant="ghost" asChild>
            <Link href="/dashboard/transactions">Full History</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {dashboard.recentTransactions.length === 0 ? (
            <p className="text-sm text-muted">No ledger transactions posted yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dashboard.recentTransactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {tx.reference_id}
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {tx.transaction_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-semibold text-heading">
                      {formatUsdt(tx.amount)} {tx.currency}
                    </TableCell>
                    <TableCell className="text-xs text-body">{tx.description}</TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(tx.created_at)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={tx.status} />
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
