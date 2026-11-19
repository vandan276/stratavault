import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Clock,
  ShieldAlert,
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
      accent: "text-blue-600 dark:text-blue-400",
    },
    {
      label: "Total Deposits",
      value: `${dashboard.metrics.totalDeposits} USDT`,
      icon: ArrowDownToLine,
      accent: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Total Withdrawals",
      value: `${dashboard.metrics.totalWithdrawals} USDT`,
      icon: ArrowUpFromLine,
      accent: "text-indigo-600 dark:text-indigo-400",
    },
    {
      label: "Active Investment Value",
      value: `${dashboard.metrics.activeInvestmentValue} USDT`,
      icon: TrendingUp,
      accent: "text-violet-600 dark:text-indigo-300",
    },
  ];

  const secondaryCards = [
    {
      label: "ROI Wallet Balance",
      value: `${dashboard.metrics.roiWalletBalance} USDT`,
      icon: Award,
      accent: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Referral Wallet Balance",
      value: `${dashboard.metrics.referralWalletBalance} USDT`,
      icon: Users,
      accent: "text-blue-600 dark:text-blue-300",
    },
    {
      label: "Approved Distributions",
      value: `${dashboard.metrics.approvedDistributions} USDT`,
      icon: Award,
      accent: "text-emerald-600 dark:text-emerald-400",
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
      <div className="meme-card overflow-hidden bg-violet-600 p-6 text-white dark:bg-violet-700">
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/70 p-2 shadow-lg ring-1 ring-white/15 sm:flex">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={48}
                height={48}
                className="h-10 w-10 object-contain"
              />
            </div>
            <div>
              <p className="font-royal text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Royalty 7 Member Portal
              </p>
              <h1 className="font-display mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
                Welcome back, {session.fullName}
              </h1>
              <p className="mt-0.5 text-sm text-slate-200/90">
                Live summary across your Main, ROI, and Referral USDT wallets.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button size="sm" variant="gold" asChild>
              <Link href="/dashboard/investments">Invest Now</Link>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              asChild
            >
              <Link href="/dashboard/deposit">Deposit USDT</Link>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              asChild
            >
              <Link href="/dashboard/withdraw">Withdraw</Link>
            </Button>
          </div>
        </div>
      </div>

      {/* G. Account Verification Status Banner */}
      {!session.emailVerified && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> Verify Your Email Address
          </AlertTitle>
          <AlertDescription className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
            <span>
              Confirm your registered email address to keep account notifications and withdrawals active.
            </span>
            <Button size="sm" variant="secondary" asChild>
              <Link href="/dashboard/profile">Account Settings</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Symmetrical 4 + 3 KPI Card Grid */}
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryCards.map((m, idx) => {
            const tileBg = [
              "bg-yellow-200 text-[#0a0a14] dark:bg-[#1b180b] dark:text-white",
              "bg-emerald-200 text-[#0a0a14] dark:bg-[#0b211a] dark:text-white",
              "bg-sky-200 text-[#0a0a14] dark:bg-[#0d1b33] dark:text-white",
              "bg-pink-200 text-[#0a0a14] dark:bg-[#241022] dark:text-white",
            ];
            return (
              <Card
                key={m.label}
                className={`fintech-card-hover ${tileBg[idx % tileBg.length]}`}
              >
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider opacity-80">
                    {m.label}
                  </span>
                  <div className="rounded-xl border-2 border-[#0a0a14] bg-white p-1.5 dark:border-amber-400/50 dark:bg-slate-900">
                    <m.icon className={`h-4 w-4 ${m.accent}`} />
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="font-mono-tabular text-2xl font-extrabold">
                    {m.value}
                  </p>
                </CardContent>
              </Card>
            );
          })}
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
              <span className="font-mono-tabular font-medium text-emerald-700 dark:text-emerald-400">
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
              <span className="font-mono-tabular text-blue-700 dark:text-blue-300">
                {dashboard.metrics.activeInvestmentValue} USDT
              </span>
            </div>
            <Button variant="outline" size="sm" className="w-full mt-2" asChild>
              <Link href="/dashboard/wallet">View My Wallets</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="fintech-card-hover">
          <CardHeader>
            <CardTitle>My Referral Team</CardTitle>
            <CardDescription>
              {referral.programActive ? "7-Level Rewards Active" : "Share your link & build your team"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Referral Code</span>
              <span className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-300">
                {referral.referralCode}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Direct Referrals (L1)</span>
              <span className="font-mono-tabular text-heading">{referral.directReferrals}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Total 7-Level Team</span>
              <span className="font-mono-tabular text-heading">{referral.totalNetworkMembers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Total Referral Earnings</span>
              <span className="font-mono-tabular font-medium text-emerald-700 dark:text-emerald-400">
                {referral.approvedRewardsTotal} USDT
              </span>
            </div>
            <Button variant="outline" size="sm" className="w-full mt-2" asChild>
              <Link href="/dashboard/referrals">Open Refer &amp; Earn</Link>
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
              <span className="text-muted">Email Verification</span>
              <StatusBadge status={session.emailVerified ? "verified" : "pending"} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Jurisdiction ({session.countryCode})</span>
              <StatusBadge status={session.jurisdictionStatus} />
            </div>
            <Button variant="outline" size="sm" className="w-full mt-2" asChild>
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
              <p className="text-sm text-muted">
                No investment positions recorded yet.
              </p>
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
                      <TableCell className="text-xs font-medium text-heading">{pos.product_name}</TableCell>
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
                      <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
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
