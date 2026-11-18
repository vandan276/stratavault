"use client";

import { useEffect, useState } from "react";
import { Scale, TrendingUp } from "lucide-react";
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

export default function InvestmentsPage() {
  const [products, setProducts] = useState<ApprovedProduct[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [positions, setPositions] = useState<PositionRow[]>([]);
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
        <h1 className="font-display text-2xl font-bold text-heading">Investment Management</h1>
        <p className="text-sm text-muted">
          Browse legally approved products, review risk disclosures, and track active or matured positions. Distributions accrue Mon–Fri (no Saturday or Sunday interest).
        </p>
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
        <h2 className="font-display text-lg font-semibold text-heading">Eligible Approved Products</h2>
        {products.length === 0 ? (
          <Alert variant="info">
            <AlertTitle className="flex items-center gap-2">
              <Scale className="h-4 w-4" /> No Products Currently Active
            </AlertTitle>
            <AlertDescription>
              Proposed investment concepts are retained as inactive drafts until licensed
              legal, financial sustainability, and verified external funding approvals are recorded.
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
                      placeholder={prod.minimum_investment}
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
