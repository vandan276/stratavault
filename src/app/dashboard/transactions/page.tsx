"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

interface LedgerRow {
  id: string;
  reference_id: string;
  transaction_type: string;
  entry_type: "DEBIT" | "CREDIT";
  amount: string;
  account_category: string;
  description: string;
  status: string;
  created_at: string;
}

export default function TransactionsPage() {
  const [entries, setEntries] = useState<LedgerRow[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  useEffect(() => {
    let active = true;
    fetch("/api/wallet").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setEntries(data.ledgerEntries);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = entries.filter((e) => {
    const matchesSearch =
      !search ||
      e.reference_id.toLowerCase().includes(search.toLowerCase()) ||
      e.description.toLowerCase().includes(search.toLowerCase());
    const matchesType = typeFilter === "all" || e.transaction_type === typeFilter;
    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Transaction History</h1>
        <p className="text-sm text-muted">
          Complete immutable audit trail of deposits, withdrawals, allocations, and distributions.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Ledger Operations</CardTitle>
            <CardDescription>{filtered.length} matching records</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="w-56"
              placeholder="Search ref or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select
              className="w-48"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All Types</option>
              <option value="deposit_credited">Deposits Credited</option>
              <option value="withdrawal_hold">Withdrawal Holds</option>
              <option value="withdrawal_settled">Withdrawals Settled</option>
              <option value="investment_allocation">Investments</option>
              <option value="distribution_payout">Distributions</option>
              <option value="referral_payout">Referral Payouts</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="text-sm text-muted">No matching transactions found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Sub-Account</TableHead>
                  <TableHead>Direction</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {row.reference_id}
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {row.transaction_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="text-xs text-body">
                      {row.account_category.replace("user_", "")}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`font-mono-tabular text-xs font-semibold ${
                          row.entry_type === "CREDIT"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {row.entry_type}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                      {formatUsdt(row.amount, 4)} USDT
                    </TableCell>
                    <TableCell className="text-xs text-body">{row.description}</TableCell>
                    <TableCell>
                      <StatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(row.created_at)}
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
