"use client";

import { useEffect, useState } from "react";
import { RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";

interface FinancialData {
  systemBalances: Array<{
    id: string;
    account_code: string;
    account_type: string;
    account_category: string;
    balance: string;
  }>;
  clientLiabilities: {
    available: string;
    pending: string;
    restricted: string;
    invested: string;
  };
  ledgerTransactions: Array<{
    id: string;
    reference_id: string;
    transaction_type: string;
    amount: string;
    status: string;
    description: string;
    user_email: string | null;
    created_at: string;
  }>;
  reconciliationRecords: Array<{
    id: string;
    run_type: string;
    status: string;
    expected_total: string;
    actual_total: string;
    variance: string;
    created_at: string;
  }>;
}

export default function AdminFinancialPage() {
  const [data, setData] = useState<FinancialData | null>(null);
  const [poolCat, setPoolCat] = useState<
    "platform_yield_funding_pool" | "platform_referral_funding_pool"
  >("platform_yield_funding_pool");
  const [poolAmount, setPoolAmount] = useState("");
  const [poolRef, setPoolRef] = useState("");
  const [revReasonMap, setRevReasonMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/financial");
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/financial").then(async (res) => {
      if (active && res.ok) setData(await res.json());
    });
    return () => {
      active = false;
    };
  }, []);

  async function runReconcile() {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/financial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reconcile" }),
    });
    const out = await res.json();
    if (!res.ok) setError(out.error || "Reconciliation failed.");
    else {
      setNotice(
        `Reconciliation complete — Ledger Invariant: ${
          out.ledgerInvariantMatched ? "MATCHED" : "MISMATCH"
        }, Wallet Parity: ${out.walletParityMatched ? "MATCHED" : "MISMATCH"}`
      );
      await load();
    }
  }

  async function handleInjectPool(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/financial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "inject_pool",
        poolCategory: poolCat,
        amount: poolAmount,
        fundingSourceReference: poolRef,
      }),
    });
    const out = await res.json();
    if (!res.ok) setError(out.error || "Pool injection failed.");
    else {
      setNotice(`External funding recorded (${out.transactionId}).`);
      setPoolAmount("");
      setPoolRef("");
      await load();
    }
  }

  async function handleReverse(txId: string) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/financial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reverse_transaction",
        originalTransactionId: txId,
        reason: revReasonMap[txId] || "Authorized accounting correction reversal",
      }),
    });
    const out = await res.json();
    if (!res.ok) setError(out.error || "Reversal failed.");
    else {
      setNotice(`Reversal entry posted (${out.transactionId}).`);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Financial &amp; Ledger Operations</h1>
          <p className="text-sm text-muted">
            Treasury balances, client liabilities, double-entry reconciliation, and authorized reversal workflows.
          </p>
        </div>
        <Button onClick={runReconcile}>
          <RefreshCw className="h-4 w-4" /> Run Automated Reconciliation
        </Button>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>System Treasury &amp; Funding Pools</CardTitle>
            <CardDescription>Derived strictly from immutable ledger entries</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {data?.systemBalances.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between border-b border-hairline pb-2"
              >
                <div>
                  <p className="font-mono-tabular font-medium text-heading">{acc.account_code}</p>
                  <p className="text-[11px] uppercase text-muted">{acc.account_type}</p>
                </div>
                <span className="font-mono-tabular font-semibold text-heading">
                  {formatUsdt(acc.balance, 4)} USDT
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Outstanding Client Liabilities</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5">
                <p className="text-muted">Available</p>
                <p className="font-mono-tabular mt-1 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatUsdt(data?.clientLiabilities.available ?? "0")} USDT
                </p>
              </div>
              <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5">
                <p className="text-muted">Pending</p>
                <p className="font-mono-tabular mt-1 text-base font-semibold text-amber-700 dark:text-amber-300">
                  {formatUsdt(data?.clientLiabilities.pending ?? "0")} USDT
                </p>
              </div>
              <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5">
                <p className="text-muted">Restricted (WD Holds)</p>
                <p className="font-mono-tabular mt-1 text-base font-semibold text-heading">
                  {formatUsdt(data?.clientLiabilities.restricted ?? "0")} USDT
                </p>
              </div>
              <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5">
                <p className="text-muted">Invested Principal</p>
                <p className="font-mono-tabular mt-1 text-base font-semibold text-[#166534] dark:text-[#b8f22c]">
                  {formatUsdt(data?.clientLiabilities.invested ?? "0")} USDT
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Allocate Verified External Funding Pool
              </CardTitle>
              <CardDescription>
                Records audited revenue funding for distributions or referral rewards (never principal).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleInjectPool} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Pool Account</Label>
                    <Select
                      value={poolCat}
                      onChange={(e) =>
                        setPoolCat(
                          e.target.value as
                            | "platform_yield_funding_pool"
                            | "platform_referral_funding_pool"
                        )
                      }
                    >
                      <option value="platform_yield_funding_pool">Yield Funding Pool</option>
                      <option value="platform_referral_funding_pool">Referral Funding Pool</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Amount (USDT)</Label>
                    <Input
                      value={poolAmount}
                      onChange={(e) => setPoolAmount(e.target.value)}
                      placeholder="1000.00"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Verified Revenue Attestation Ref</Label>
                  <Input
                    value={poolRef}
                    onChange={(e) => setPoolRef(e.target.value)}
                    placeholder="TREASURY-AUDIT-2026-Q4"
                    required
                  />
                </div>
                <Button type="submit" size="sm">
                  Record Verified Funding
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reconciliation Records</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Check</TableHead>
                <TableHead>Expected</TableHead>
                <TableHead>Actual</TableHead>
                <TableHead>Variance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.reconciliationRecords.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs capitalize">
                    {r.run_type.replace(/_/g, " ")}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {formatUsdt(r.expected_total, 4)}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {formatUsdt(r.actual_total, 4)}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {formatUsdt(r.variance, 4)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-xs text-muted">
                    {formatUtcDate(r.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Double-Entry Ledger Explorer</CardTitle>
          <CardDescription>
            Historical rows cannot be edited; corrections execute via compensating reversal transactions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ref ID</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Reversal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.ledgerTransactions.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell className="font-mono-tabular text-xs text-body">
                    {tx.reference_id}
                  </TableCell>
                  <TableCell className="text-xs text-muted">
                    {tx.user_email ?? "SYSTEM"}
                  </TableCell>
                  <TableCell className="text-xs capitalize">
                    {tx.transaction_type.replace(/_/g, " ")}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                    {formatUsdt(tx.amount, 4)} USDT
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={tx.status} />
                  </TableCell>
                  <TableCell>
                    {tx.status === "posted" && tx.transaction_type !== "reversal" && (
                      <div className="flex gap-1.5">
                        <Input
                          className="h-7 w-36 text-xs"
                          placeholder="Reason..."
                          value={revReasonMap[tx.id] ?? ""}
                          onChange={(e) =>
                            setRevReasonMap((p) => ({ ...p, [tx.id]: e.target.value }))
                          }
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => handleReverse(tx.id)}
                        >
                          <RotateCcw className="h-3 w-3" /> Reverse
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
