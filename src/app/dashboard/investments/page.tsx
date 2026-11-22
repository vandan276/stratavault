"use client";

import { useEffect, useState } from "react";
import { Award, Clock, Scale, TrendingUp, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUsdt } from "@/lib/math/decimal";
import { formatUtcDate } from "@/lib/utils";

interface ApprovedProduct {
  id: string;
  code: string;
  name: string;
  description: string;
  currency: string;
  minimum_investment: string;
  maximum_investment: string;
  duration_days: number;
  distribution_frequency: string;
  approved_return_methodology: string;
  risk_classification: string;
  principal_repayment_policy: string;
  disclosure_document_title: string;
  disclosure_document_text: string;
}

interface ApplicationRow {
  id: string;
  product_name: string;
  amount: string;
  status: string;
  rejection_reason: string | null;
  created_at: string;
}

interface PositionRow {
  id: string;
  product_name: string;
  principal_amount: string;
  approved_rate_percent: string;
  total_distributions_paid: string;
  status: string;
  started_at: string;
  maturity_at: string;
  principal_returned: boolean;
}

interface DistributionRow {
  id: string;
  position_id: string;
  product_name: string;
  period_number: number | null;
  scheduled_date: string | null;
  amount: string;
  funding_source_reference: string;
  status: string;
  posted_at: string;
}

interface RoiSummary {
  roiWalletBalance: string;
  totalProfitPaid: string;
  todayProfit: string;
  nextPayoutDate: string | null;
  nextPayoutAmount: string;
}

export default function InvestmentsPage() {
  const [products, setProducts] = useState<ApprovedProduct[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [positions, setPositions] = useState<PositionRow[]>([]);
  const [distributions, setDistributions] = useState<DistributionRow[]>([]);
  const [roiSummary, setRoiSummary] = useState<RoiSummary>({
    roiWalletBalance: "0",
    totalProfitPaid: "0",
    todayProfit: "0",
    nextPayoutDate: null,
    nextPayoutAmount: "0",
  });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [acceptedMap, setAcceptedMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/investments");
    if (res.ok) {
      const data = await res.json();
      setProducts(data.approvedProducts);
      setApplications(data.applications);
      setPositions(data.positions);
      setDistributions(data.distributions ?? []);
      if (data.roiSummary) setRoiSummary(data.roiSummary);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/investments").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setProducts(data.approvedProducts);
        setApplications(data.applications);
        setPositions(data.positions);
        setDistributions(data.distributions ?? []);
        if (data.roiSummary) setRoiSummary(data.roiSummary);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleApply(productId: string) {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/investments/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          amount: amounts[productId] ?? "",
          disclosureAccepted: Boolean(acceptedMap[productId]),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to activate investment.");
      } else {
        setNotice(
          `Investment position ${(data.positionId ?? data.applicationId).slice(0, 8)} activated immediately.`
        );
        await load();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Investment Plans &amp; Daily ROI</h1>
        <p className="text-sm text-muted">
          Daily ROI profits are credited automatically at 12:00 AM IST (Mon–Fri) directly into your ROI Wallet. No interest accrues on Saturday or Sunday.
        </p>
      </div>

      {/* Live Daily ROI Profit Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="paynx-lime-card rounded-2xl p-6">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0d3116]">
              ROI Wallet Balance
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0c1a08] text-[#c8fa4e]">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#091a07]">
            {formatUsdt(roiSummary.roiWalletBalance)} USDT
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#0d3116]/80">
            Total ROI earned: {formatUsdt(roiSummary.totalProfitPaid)} USDT
          </p>
        </div>

        <Card className="fintech-card-hover">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Today&apos;s ROI Profit
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
              <Award className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="font-mono-tabular text-2xl font-bold text-[#166534] dark:text-[#b8f22c]">
              +{formatUsdt(roiSummary.todayProfit)} USDT
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Auto-credited every night at 12:00 AM IST (Mon–Fri)
            </p>
          </CardContent>
        </Card>

        <Card className="fintech-card-hover">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Next Midnight Payout
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="font-mono-tabular text-2xl font-bold text-heading">
              {roiSummary.nextPayoutDate
                ? `+${formatUsdt(roiSummary.nextPayoutAmount)} USDT`
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {roiSummary.nextPayoutDate
                ? `${roiSummary.nextPayoutDate} at 12:00 AM IST`
                : "Activate a plan to schedule Mon–Fri payouts"}
            </p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert variant="verified">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-heading">Available USDT Plans</h2>
        {products.length === 0 ? (
          <Alert variant="info">
            <AlertTitle className="flex items-center gap-2">
              <Scale className="h-4 w-4" /> No Plans Currently Open
            </AlertTitle>
            <AlertDescription>
              Check back shortly—new USDT plans will appear here automatically as soon as they open.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {products.map((prod) => (
              <Card key={prod.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Badge variant="verified">Approved &amp; Active</Badge>
                    <Badge variant="secondary" className="uppercase">
                      Risk: {prod.risk_classification}
                    </Badge>
                  </div>
                  <CardTitle className="pt-2">{prod.name}</CardTitle>
                  <CardDescription>{prod.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/60 p-3.5">
                    <div>
                      <span className="text-muted">Min / Max</span>
                      <p className="font-mono-tabular font-medium text-heading">
                        {formatUsdt(prod.minimum_investment)} – {formatUsdt(prod.maximum_investment)} USDT
                      </p>
                    </div>
                    <div>
                      <span className="text-muted">Duration</span>
                      <p className="text-heading">
                        {prod.duration_days} days ({prod.distribution_frequency})
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-hairline p-3.5 text-muted">
                    <p className="font-semibold text-heading mb-1">{prod.disclosure_document_title}</p>
                    <p className="leading-relaxed">{prod.disclosure_document_text}</p>
                  </div>

                  <div className="space-y-2">
                    <Label>Allocation Amount (USDT)</Label>
                    <Input
                      value={amounts[prod.id] ?? ""}
                      onChange={(e) =>
                        setAmounts((prev) => ({ ...prev, [prod.id]: e.target.value }))
                      }
                      placeholder={formatUsdt(prod.minimum_investment)}
                    />
                  </div>

                  <label className="flex items-start gap-2 text-body cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(acceptedMap[prod.id])}
                      onChange={(e) =>
                        setAcceptedMap((prev) => ({ ...prev, [prod.id]: e.target.checked }))
                      }
                      className="mt-0.5"
                    />
                    <span>I have read and accept the Product Risk Disclosure above.</span>
                  </label>

                  <Button
                    className="w-full"
                    disabled={loading}
                    onClick={() => handleApply(prod.id)}
                  >
                    <TrendingUp className="h-4 w-4" /> Invest Now &amp; Activate
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Active &amp; Completed Positions</CardTitle>
        </CardHeader>
        <CardContent>
          {positions.length === 0 ? (
            <p className="text-sm text-muted">No active or matured positions.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Principal</TableHead>
                  <TableHead>Distributions Paid</TableHead>
                  <TableHead>Start</TableHead>
                  <TableHead>Maturity</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.map((pos) => (
                  <TableRow key={pos.id}>
                    <TableCell className="text-xs font-medium text-heading">{pos.product_name}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {formatUsdt(pos.principal_amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(pos.total_distributions_paid)} USDT
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(pos.started_at)}
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(pos.maturity_at)}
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
          <CardTitle>Daily ROI Profit History</CardTitle>
          <CardDescription>
            Every midnight (12:00 AM IST) profit credit deposited into your ROI Wallet
          </CardDescription>
        </CardHeader>
        <CardContent>
          {distributions.length === 0 ? (
            <p className="text-sm text-muted">
              No daily ROI payouts credited yet. Active investments earn Mon–Fri at 12:00 AM IST.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Plan</TableHead>
                  <TableHead>Day</TableHead>
                  <TableHead>Profit Credited</TableHead>
                  <TableHead>Wallet</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distributions.map((dist) => (
                  <TableRow key={dist.id}>
                    <TableCell className="text-xs font-medium text-heading">
                      {dist.product_name}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {dist.period_number ? `Day ${dist.period_number}` : "—"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      +{formatUsdt(dist.amount)} USDT
                    </TableCell>
                    <TableCell className="text-xs text-body">ROI Wallet</TableCell>
                    <TableCell className="text-xs text-muted">
                      {dist.scheduled_date
                        ? `${dist.scheduled_date.slice(0, 10)} (12:00 AM IST)`
                        : formatUtcDate(dist.posted_at)}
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

      <Card>
        <CardHeader>
          <CardTitle>Allocation History</CardTitle>
        </CardHeader>
        <CardContent>
          {applications.length === 0 ? (
            <p className="text-sm text-muted">No investment allocations yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>Submitted</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applications.map((app) => (
                  <TableRow key={app.id}>
                    <TableCell className="text-xs font-medium text-heading">{app.product_name}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {formatUsdt(app.amount)} USDT
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={app.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {app.rejection_reason ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(app.created_at)}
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
