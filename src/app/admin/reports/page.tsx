"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const REPORT_TYPES = [
  { kind: "daily", title: "Daily Activity Summary", desc: "24-hour ledger counts and settled USDT volume by operation type." },
  { kind: "weekly", title: "Weekly Operations Report", desc: "7-day cumulative financial & treasury operations breakdown." },
  { kind: "monthly", title: "Monthly Governance Statement", desc: "30-day transaction summary across all ledger categories." },
  { kind: "users", title: "Registered User & KYC Report", desc: "Client directory, country codes, KYC status, and available balances." },
  { kind: "deposits", title: "Cryptocurrency Deposit Report", desc: "BEP20 & TRC20 deposit records, tx hashes, confirmations, and discrepancies." },
  { kind: "withdrawals", title: "Withdrawal Settlement Report", desc: "Withdrawal requests, fees, net payouts, destinations, and tx hashes." },
  { kind: "financial", title: "Full Ledger Transactions Export", desc: "Double-entry ledger transaction history and reversal trail." },
  { kind: "referrals", title: "Referral Rewards Audit Report", desc: "7-level eligible rewards, funding sources, and approval status." },
];

export default function AdminReportsPage() {
  const [preview, setPreview] = useState<{ kind: string; count: number; rows: Record<string, unknown>[] } | null>(null);

  async function loadPreview(kind: string) {
    const res = await fetch(`/api/admin/reports?kind=${kind}&format=json`);
    if (res.ok) setPreview(await res.json());
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Reports &amp; Regulatory Exports</h1>
        <p className="text-sm text-muted">
          Generate CSV and Excel (.xlsx) exports backed directly by PostgreSQL financial &amp; operational tables.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {REPORT_TYPES.map((r) => (
          <Card key={r.kind}>
            <CardHeader>
              <FileSpreadsheet className="mb-1 h-5 w-5 text-blue-600 dark:text-blue-400" />
              <CardTitle className="text-sm">{r.title}</CardTitle>
              <CardDescription className="text-xs">{r.desc}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => loadPreview(r.kind)}>
                Preview
              </Button>
              <Button size="sm" variant="secondary" asChild>
                <a href={`/api/admin/reports?kind=${r.kind}&format=csv`}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </a>
              </Button>
              <Button size="sm" asChild>
                <a href={`/api/admin/reports?kind=${r.kind}&format=xlsx`}>
                  <Download className="h-3.5 w-3.5" /> Excel
                </a>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle className="capitalize">{preview.kind} Preview ({preview.count} rows)</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <pre className="rounded-xl border border-hairline bg-subtle/60 p-4 font-mono-tabular text-xs text-body max-h-96 overflow-auto">
              {JSON.stringify(preview.rows.slice(0, 20), null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
