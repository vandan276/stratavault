"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { formatUsdt } from "@/lib/math/decimal";
import { formatUtcDate, truncateMiddle } from "@/lib/utils";

interface Bep20HistoryItem {
  id: string;
  depositAddress: string;
  expectedAmount: string | null;
  amountDetected: string;
  confirmations: number;
  requiredConfirmations: number;
  status: "AWAITING_PAYMENT" | "DETECTED" | "PAID" | "EXPIRED";
  txHash: string | null;
  paidAt: string | null;
  createdAt: string;
  explorerAddressUrl: string;
  explorerTxUrl: string | null;
}

function mapDisplayStatus(status: Bep20HistoryItem["status"]): string {
  if (status === "PAID") return "Confirmed";
  if (status === "EXPIRED") return "Expired";
  return "Pending";
}

export function Bep20DepositHistoryCard() {
  const [rows, setRows] = useState<Bep20HistoryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set("status", statusFilter);
    if (search.trim()) qs.set("search", search.trim());
    const res = await fetch(`/api/v1/deposit/history?${qs.toString()}`);
    if (!res.ok) return null;
    const data = await res.json();
    return (data.deposits ?? []) as Bep20HistoryItem[];
  }, [statusFilter, search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchHistory();
      if (items) setRows(items);
    } finally {
      setLoading(false);
    }
  }, [fetchHistory]);

  useEffect(() => {
    let active = true;
    fetchHistory()
      .then((items) => {
        if (active && items) setRows(items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchHistory]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>BEP-20 Auto-Deposit Sessions</CardTitle>
          <CardDescription>
            10-minute unique HD deposit sessions, on-chain BscScan proofs, and E-Wallet credit timestamps.
          </CardDescription>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Select
            className="w-36"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PENDING">Pending</option>
            <option value="EXPIRED">Expired</option>
          </Select>
          <Input
            className="w-52"
            placeholder="Address or TX hash..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" /> Filter
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </form>
      </CardHeader>

      <CardContent>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            {loading ? "Loading BEP-20 deposit sessions..." : "No BEP-20 auto-deposit sessions recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date &amp; Time</TableHead>
                  <TableHead>Deposit Address</TableHead>
                  <TableHead>Amount (USDT)</TableHead>
                  <TableHead>Blockchain TX Hash</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Credited to E-Wallet</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted">
                      {formatUtcDate(row.createdAt)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      <a
                        href={row.explorerAddressUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        {truncateMiddle(row.depositAddress, 8, 6)}
                        <ArrowUpRight className="h-3 w-3 text-muted" />
                      </a>
                    </TableCell>
                    <TableCell className="font-mono-tabular font-semibold">
                      {Number(row.amountDetected) > 0
                        ? `${formatUsdt(row.amountDetected)} USDT`
                        : row.expectedAmount
                          ? `${formatUsdt(row.expectedAmount)} (est.)`
                          : "—"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {row.txHash && row.explorerTxUrl ? (
                        <a
                          href={row.explorerTxUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#166534] hover:underline dark:text-[#b8f22c]"
                        >
                          {truncateMiddle(row.txHash, 10, 6)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={mapDisplayStatus(row.status)} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted">
                      {row.paidAt ? formatUtcDate(row.paidAt) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
