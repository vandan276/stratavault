"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

interface WalletResponse {
  wallet: {
    currency: string;
    totalBalance: string;
    availableBalance: string;
    pendingBalance: string;
    restrictedBalance: string;
    investedBalance: string;
    approvedDistributions: string;
  };
  ledgerEntries: Array<{
    id: string;
    transaction_id: string;
    reference_id: string;
    transaction_type: string;
    entry_type: "DEBIT" | "CREDIT";
    amount: string;
    account_category: string;
    description: string;
    status: string;
    created_at: string;
  }>;
}

export default function WalletPage() {
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/wallet");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/wallet").then(async (res) => {
      if (active && res.ok) setData(await res.json());
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const w = data?.wallet;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Wallet &amp; Double-Entry Ledger</h1>
          <p className="text-sm text-muted">
            Balances are derived from immutable ledger entries. Historical entries cannot be altered.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button size="sm" asChild>
            <Link href="/dashboard/deposit">
              <ArrowDownToLine className="h-4 w-4" /> Deposit USDT
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/deposit-history">
              <ReceiptText className="h-4 w-4" /> Deposit History
            </Link>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <Link href="/dashboard/withdraw">
              <ArrowUpFromLine className="h-4 w-4" /> Withdraw
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: "Total Balance", val: w?.totalBalance ?? "0.0000" },
          { label: "Available Balance", val: w?.availableBalance ?? "0.0000", cls: "text-emerald-700 dark:text-emerald-400" },
          { label: "Pending Balance", val: w?.pendingBalance ?? "0.0000", cls: "text-amber-700 dark:text-amber-300" },
          { label: "Restricted Balance", val: w?.restrictedBalance ?? "0.0000", cls: "text-body" },
          { label: "Invested Principal", val: w?.investedBalance ?? "0.0000", cls: "text-blue-700 dark:text-blue-300" },
          { label: "Approved Distributions", val: w?.approvedDistributions ?? "0.0000", cls: "text-emerald-700 dark:text-emerald-400" },
        ].map((item) => (
          <Card key={item.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                {item.label}
              </span>
              <Wallet className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </CardHeader>
            <CardContent>
              <p className={`font-mono-tabular text-xl font-semibold ${item.cls ?? "text-heading"}`}>
                {item.val} USDT
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Double-Entry Account Ledger Entries</CardTitle>
          <CardDescription>
            Every debit and credit leg recorded on your segregated USDT sub-accounts
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data || data.ledgerEntries.length === 0 ? (
            <p className="text-sm text-muted">No ledger entries recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref ID</TableHead>
                  <TableHead>Sub-Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Dr / Cr</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.ledgerEntries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {entry.reference_id}
                    </TableCell>
                    <TableCell className="text-xs text-body">
                      {entry.account_category.replace("user_", "")}
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {entry.transaction_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`font-mono-tabular text-xs font-semibold ${
                          entry.entry_type === "CREDIT"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {entry.entry_type}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                      {formatUsdt(entry.amount, 4)} USDT
                    </TableCell>
                    <TableCell className="text-xs text-body">{entry.description}</TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(entry.created_at)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={entry.status} />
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
