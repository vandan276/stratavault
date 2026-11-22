"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate, truncateMiddle } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";
import { Bep20DepositHistoryCard } from "@/components/deposit/Bep20DepositHistoryCard";

interface DepositHistoryRow {
  id: string;
  payment_reference: string;
  currency: string;
  network_code: "BEP20" | "TRC20";
  deposit_address: string;
  token_contract: string;
  expected_amount: string | null;
  received_amount: string | null;
  tx_hash: string | null;
  confirmations: number;
  required_confirmations: number;
  status: string;
  discrepancy_type: string;
  created_at: string;
  explorerTxUrl: string | null;
  explorerAddressUrl: string | null;
}

interface DepositDetailPayload {
  request: {
    id: string;
    payment_reference: string;
    network_code: "BEP20" | "TRC20";
    token_symbol: string;
    deposit_address: string;
    token_contract: string;
    expected_amount: string | null;
    received_amount: string | null;
    confirmations: number;
    required_confirmations: number;
    status: string;
    discrepancy_type: string;
    tx_hash: string | null;
    from_address: string | null;
    block_number: string | null;
    review_notes: string | null;
    expires_at: string;
    detected_at: string | null;
    confirmed_at: string | null;
    credited_at: string | null;
    created_at: string;
    explorerTxUrl: string | null;
    explorerAddressUrl: string | null;
  };
  auditLogs: Array<{
    id: number;
    actor_type: string;
    event_type: string;
    previous_status: string | null;
    new_status: string | null;
    tx_hash: string | null;
    amount: string | null;
    created_at: string;
  }>;
}

export default function DepositHistoryPage() {
  const [deposits, setDeposits] = useState<DepositHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDetail, setSelectedDetail] = useState<DepositDetailPayload | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/deposits");
      if (res.ok) {
        const data = await res.json();
        setDeposits(data.deposits ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/deposits").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setDeposits(data.deposits ?? []);
      }
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function openDetail(id: string) {
    const res = await fetch(`/api/deposits/${encodeURIComponent(id)}?sync=1`);
    if (res.ok) {
      setSelectedDetail(await res.json());
      setDialogOpen(true);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Deposit History</h1>
          <p className="text-sm text-muted">
            Full USDT gateway invoice history, confirmation progress, and on-chain explorer inspection.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" asChild>
            <Link href="/dashboard/deposit">
              <ArrowDownToLine className="h-4 w-4" /> New Deposit
            </Link>
          </Button>
        </div>
      </div>

      <Bep20DepositHistoryCard />

      <Card>
        <CardHeader>
          <CardTitle>All Gateway Deposits</CardTitle>
          <CardDescription>{deposits.length} payment request record(s)</CardDescription>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted">No deposit transactions found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Transaction ID / Ref</TableHead>
                  <TableHead>Deposit Date</TableHead>
                  <TableHead>Crypto</TableHead>
                  <TableHead>Network</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Transaction Hash</TableHead>
                  <TableHead>Confirmations</TableHead>
                  <TableHead>Payment Status</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deposits.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                      <div>{row.payment_reference}</div>
                      <div className="text-[10px] text-muted">{row.id.slice(0, 8)}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(row.created_at)}
                    </TableCell>
                    <TableCell className="text-xs font-semibold text-heading">
                      {row.currency}
                    </TableCell>
                    <TableCell className="text-xs text-body">{row.network_code}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {row.received_amount ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatUsdt(row.received_amount)} USDT
                        </span>
                      ) : row.expected_amount ? (
                        <span className="text-muted">
                          {formatUsdt(row.expected_amount)} USDT (exp)
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {row.tx_hash && row.explorerTxUrl ? (
                        <a
                          href={row.explorerTxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#166534] hover:underline dark:text-[#b8f22c]"
                        >
                          {truncateMiddle(row.tx_hash, 8, 8)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-body">
                      {row.confirmations}/{row.required_confirmations}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={row.status} />
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void openDetail(row.id)}
                      >
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Deposit Transaction Details ·{" "}
              {selectedDetail?.request.payment_reference ?? ""}
            </DialogTitle>
            <DialogDescription>
              Verified blockchain state and immutable payment audit trail.
            </DialogDescription>
          </DialogHeader>
          {selectedDetail && (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 rounded-xl border border-hairline bg-subtle/40 p-4 sm:grid-cols-2">
                <div>
                  <span className="text-muted">Status</span>
                  <div className="mt-1">
                    <StatusBadge status={selectedDetail.request.status} />
                  </div>
                </div>
                <div>
                  <span className="text-muted">Network &amp; Asset</span>
                  <p className="mt-1 font-semibold text-heading">
                    {selectedDetail.request.token_symbol} ({selectedDetail.request.network_code})
                  </p>
                </div>
                <div>
                  <span className="text-muted">Deposit Address</span>
                  <p className="mt-1 font-mono-tabular break-all text-heading">
                    {selectedDetail.request.deposit_address}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Verified Amount</span>
                  <p className="mt-1 font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {selectedDetail.request.received_amount
                      ? `${formatUsdt(selectedDetail.request.received_amount)} USDT`
                      : "Pending payment"}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Confirmations</span>
                  <p className="mt-1 font-mono-tabular text-heading">
                    {selectedDetail.request.confirmations} /{" "}
                    {selectedDetail.request.required_confirmations}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Block Number</span>
                  <p className="mt-1 font-mono-tabular text-heading">
                    {selectedDetail.request.block_number ?? "—"}
                  </p>
                </div>
              </div>

              {selectedDetail.request.tx_hash && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-subtle/40 p-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-muted">On-Chain Transaction Hash</span>
                    <p className="mt-0.5 font-mono-tabular break-all text-heading">
                      {selectedDetail.request.tx_hash}
                    </p>
                  </div>
                  {selectedDetail.request.explorerTxUrl && (
                    <Button size="sm" variant="outline" asChild>
                      <a
                        href={selectedDetail.request.explorerTxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Explorer <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              )}

              {selectedDetail.request.review_notes && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-3 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                  <strong>Review Note:</strong> {selectedDetail.request.review_notes}
                </div>
              )}

              <div className="space-y-2">
                <p className="font-semibold text-heading">Payment Audit Timeline</p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-hairline p-3">
                  {selectedDetail.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-1.5 last:border-0 last:pb-0"
                    >
                      <div>
                        <span className="font-semibold text-heading">{log.event_type}</span>
                        {log.new_status && (
                          <span className="ml-2 text-muted">
                            {log.previous_status ? `${log.previous_status} → ` : ""}
                            {log.new_status}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted">
                        {formatUtcDate(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
