"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { formatUtcDate, truncateMiddle } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";

interface AdminKpis {
  total_deposits: string;
  confirmed_deposits: string;
  pending_deposits: string;
  failed_deposits: string;
  total_usdt_received: string;
  bep20_volume: string;
  trc20_volume: string;
  suspicious_transactions: string;
}

interface AdminPaymentRow {
  id: string;
  payment_reference: string;
  user_id: string;
  user_email: string;
  network_code: "BEP20" | "TRC20";
  token_symbol: string;
  deposit_address: string;
  expected_amount: string | null;
  received_amount: string | null;
  tx_hash: string | null;
  confirmations: number;
  required_confirmations: number;
  status: string;
  discrepancy_type: string;
  reorg_detected: boolean;
  review_notes: string | null;
  created_at: string;
  explorerTxUrl: string | null;
  explorerAddressUrl: string | null;
}

interface UnmatchedTxRow {
  id: string;
  network_code: string;
  tx_hash: string;
  block_number: string;
  from_address: string;
  to_address: string;
  amount: string;
  confirmations: number;
  status: string;
  created_at: string;
}

interface InspectionPayload {
  request: (AdminPaymentRow & {
    user_name?: string;
    token_contract: string;
    from_address: string | null;
    block_number: string | null;
    detected_at: string | null;
    confirmed_at: string | null;
    credited_at: string | null;
  }) | null;
  transactions: Array<{
    id: string;
    tx_hash: string;
    log_index: number;
    block_number: string | null;
    from_address: string;
    to_address: string;
    token_contract: string;
    amount: string;
    confirmations: number;
    status: string;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: number;
    actor_type: string;
    actor_email: string | null;
    event_type: string;
    previous_status: string | null;
    new_status: string | null;
    tx_hash: string | null;
    amount: string | null;
    created_at: string;
  }>;
}

export default function AdminCryptoPaymentsPage() {
  const [kpis, setKpis] = useState<AdminKpis | null>(null);
  const [deposits, setDeposits] = useState<AdminPaymentRow[]>([]);
  const [unmatched, setUnmatched] = useState<UnmatchedTxRow[]>([]);
  const [network, setNetwork] = useState("");
  const [status, setStatus] = useState("");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [txHashFilter, setTxHashFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<InspectionPayload | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [reviewNotes, setReviewNotes] = useState("");

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (network) p.set("network", network);
    if (status) p.set("status", status);
    if (userIdFilter.trim()) p.set("userId", userIdFilter.trim());
    if (txHashFilter.trim()) p.set("txHash", txHashFilter.trim());
    if (dateFrom) p.set("dateFrom", dateFrom);
    if (dateTo) p.set("dateTo", dateTo);
    return p.toString();
  }, [network, status, userIdFilter, txHashFilter, dateFrom, dateTo]);

  const load = useCallback(async () => {
    const q = buildQuery();
    const res = await fetch(`/api/admin/crypto-payments${q ? `?${q}` : ""}`);
    if (res.ok) {
      const data = await res.json();
      setKpis(data.kpis);
      setDeposits(data.deposits ?? []);
      setUnmatched(data.unmatchedTransactions ?? []);
    }
  }, [buildQuery]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/crypto-payments").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setKpis(data.kpis);
        setDeposits(data.deposits ?? []);
        setUnmatched(data.unmatchedTransactions ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function inspectRequest(id: string) {
    const res = await fetch(`/api/admin/crypto-payments?inspectId=${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = await res.json();
      setInspection(data.inspection);
      setReviewNotes("");
      setInspectOpen(true);
    }
  }

  async function handleRunListenerScan() {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/crypto-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_listener_scan", network: "ALL" }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Failed to execute blockchain listener scan.");
      else {
        setNotice(
          `Listener scan completed · BEP20 detected: ${data.telemetry?.bep20?.detectedCount ?? 0} · TRC20 detected: ${data.telemetry?.trc20?.detectedCount ?? 0}`
        );
        await load();
      }
    } finally {
      setScanning(false);
    }
  }

  async function handleResolveReview(
    requestId: string,
    decision: "credit_verified_amount" | "mark_failed"
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/crypto-payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve_review",
        requestId,
        decision,
        notes:
          reviewNotes.trim().length >= 5
            ? reviewNotes.trim()
            : decision === "credit_verified_amount"
            ? "Compliance reviewed verified on-chain transfer and approved ledger credit."
            : "Compliance rejected anomalous deposit after blockchain verification.",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Review resolution failed.");
      return;
    }
    setNotice(`Deposit ${requestId.slice(0, 8)} resolved to ${data.status}.`);
    setInspectOpen(false);
    await load();
  }

  async function handleSyncConfirmations(requestId: string, txHash: string) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/crypto-payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync_confirmations", requestId, txHash }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Confirmation sync failed.");
      return;
    }
    setNotice(`Synced on-chain status: ${data.status} (${data.confirmations ?? 0} confs).`);
    await inspectRequest(requestId);
    await load();
  }

  const exportUrl = (fmt: "csv" | "xlsx") => {
    const q = buildQuery();
    return `/api/admin/crypto-payments/export?format=${fmt}${q ? `&${q}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Crypto Payments Gateway Monitor
          </h1>
          <p className="text-sm text-muted">
            Full operational oversight of BEP20 &amp; TRC20 custody deposits, confirmation finality, and compliance queues.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleRunListenerScan()} disabled={scanning}>
            <RefreshCw className={`h-4 w-4 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Scanning Nodes..." : "Run Listener Scan"}
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <a href={exportUrl("csv")}>
              <Download className="h-4 w-4" /> Export CSV
            </a>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <a href={exportUrl("xlsx")}>
              <Download className="h-4 w-4" /> Export Excel
            </a>
          </Button>
        </div>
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

      {/* 8 Requested Dashboard KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Deposits", val: kpis?.total_deposits ?? "0", cls: "text-heading" },
          { label: "Confirmed Deposits", val: kpis?.confirmed_deposits ?? "0", cls: "text-emerald-700 dark:text-emerald-400" },
          { label: "Pending Deposits", val: kpis?.pending_deposits ?? "0", cls: "text-amber-700 dark:text-amber-300" },
          { label: "Failed Deposits", val: kpis?.failed_deposits ?? "0", cls: "text-red-700 dark:text-red-400" },
          { label: "Total USDT Received", val: `${formatUsdt(kpis?.total_usdt_received ?? "0")} USDT`, cls: "text-emerald-700 dark:text-emerald-400" },
          { label: "BEP20 Volume", val: `${formatUsdt(kpis?.bep20_volume ?? "0")} USDT`, cls: "text-blue-700 dark:text-blue-300" },
          { label: "TRC20 Volume", val: `${formatUsdt(kpis?.trc20_volume ?? "0")} USDT`, cls: "text-indigo-700 dark:text-indigo-300" },
          { label: "Suspicious Transactions", val: kpis?.suspicious_transactions ?? "0", cls: "text-red-700 dark:text-red-400" },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardHeader className="pb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {kpi.label}
              </span>
            </CardHeader>
            <CardContent>
              <p className={`font-mono-tabular text-xl font-bold ${kpi.cls}`}>{kpi.val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Search &amp; Filter Gateway Deposits</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load();
            }}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
          >
            <Input
              placeholder="User ID or email..."
              value={userIdFilter}
              onChange={(e) => setUserIdFilter(e.target.value)}
            />
            <Input
              placeholder="Tx hash or SV-PAY ref..."
              value={txHashFilter}
              onChange={(e) => setTxHashFilter(e.target.value)}
            />
            <Select value={network} onChange={(e) => setNetwork(e.target.value)}>
              <option value="">All Networks</option>
              <option value="BEP20">BEP20</option>
              <option value="TRC20">TRC20</option>
            </Select>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="Waiting for Payment">Waiting for Payment</option>
              <option value="Detected">Detected</option>
              <option value="Confirming">Confirming</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Credited">Credited</option>
              <option value="Under Review">Under Review</option>
              <option value="Expired">Expired</option>
              <option value="Failed">Failed</option>
            </Select>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From date"
            />
            <div className="flex gap-2">
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="To date"
              />
              <Button type="submit" variant="secondary">
                <Search className="h-4 w-4" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Main Gateway Payments Table */}
      <Card>
        <CardHeader>
          <CardTitle>Gateway Deposit Requests ({deposits.length})</CardTitle>
          <CardDescription>
            Click Inspect to review blockchain confirmation receipts, audit logs, and suspicious holds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference / Date</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Network</TableHead>
                <TableHead>Deposit Address</TableHead>
                <TableHead>Received Amount</TableHead>
                <TableHead>Confirmations</TableHead>
                <TableHead>Tx Hash</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deposits.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-xs">
                    <div className="font-mono-tabular font-semibold text-heading">
                      {row.payment_reference}
                    </div>
                    <div className="text-[11px] text-muted">
                      {formatUtcDate(row.created_at)}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-medium text-heading">{row.user_email}</div>
                    <div className="font-mono-tabular text-[10px] text-muted">
                      {row.user_id.slice(0, 8)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{row.network_code}</Badge>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs text-body">
                    {truncateMiddle(row.deposit_address, 8, 6)}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {row.received_amount ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatUsdt(row.received_amount)} USDT
                      </span>
                    ) : row.expected_amount ? (
                      <span className="text-muted">
                        exp {formatUsdt(row.expected_amount)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {row.confirmations}/{row.required_confirmations}
                    {row.reorg_detected && (
                      <span className="ml-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                        (reorg)
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {row.tx_hash && row.explorerTxUrl ? (
                      <a
                        href={row.explorerTxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {truncateMiddle(row.tx_hash, 6, 6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <StatusBadge status={row.status} />
                      {row.discrepancy_type !== "none" && (
                        <div className="text-[10px] font-medium capitalize text-amber-700 dark:text-amber-300">
                          {row.discrepancy_type.replace(/_/g, " ")}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant={row.status === "Under Review" ? "secondary" : "ghost"}
                      onClick={() => void inspectRequest(row.id)}
                    >
                      {row.status === "Under Review" ? "Review" : "Inspect"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Unmatched Inbound Transfers Detected on Shared Treasury */}
      {unmatched.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Unmatched Shared-Treasury Transfers ({unmatched.length})
            </CardTitle>
            <CardDescription>
              Inbound USDT events detected on shared addresses without an unambiguous user invoice match.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Network</TableHead>
                  <TableHead>Tx Hash</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Block</TableHead>
                  <TableHead>Confirmations</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unmatched.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell>{tx.network_code}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {truncateMiddle(tx.tx_hash, 10, 8)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {truncateMiddle(tx.from_address, 6, 6)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {truncateMiddle(tx.to_address, 6, 6)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-semibold">
                      {formatUsdt(tx.amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">{tx.block_number}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">{tx.confirmations}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Inspection & Compliance Resolution Modal */}
      <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Payment Inspection · {inspection?.request?.payment_reference ?? ""}
            </DialogTitle>
            <DialogDescription>
              On-chain verification trace, payment audit trail, and manual compliance resolution controls.
            </DialogDescription>
          </DialogHeader>

          {inspection?.request && (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 rounded-xl border border-hairline bg-subtle/40 p-4 sm:grid-cols-3">
                <div>
                  <span className="text-muted">User</span>
                  <p className="mt-0.5 font-semibold text-heading">
                    {inspection.request.user_email}
                  </p>
                  <p className="font-mono-tabular text-[10px] text-muted">
                    {inspection.request.user_id}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Network &amp; Status</span>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge variant="secondary">{inspection.request.network_code}</Badge>
                    <StatusBadge status={inspection.request.status} />
                  </div>
                </div>
                <div>
                  <span className="text-muted">Verified vs Expected</span>
                  <p className="mt-0.5 font-mono-tabular font-semibold text-heading">
                    {inspection.request.received_amount
                      ? `${formatUsdt(inspection.request.received_amount)} USDT`
                      : "Pending"}{" "}
                    /{" "}
                    {inspection.request.expected_amount
                      ? `${formatUsdt(inspection.request.expected_amount)} USDT`
                      : "Open"}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted">Deposit Address</span>
                  <p className="mt-0.5 font-mono-tabular break-all text-heading">
                    {inspection.request.deposit_address}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Confirmations</span>
                  <p className="mt-0.5 font-mono-tabular font-semibold text-heading">
                    {inspection.request.confirmations} /{" "}
                    {inspection.request.required_confirmations}
                  </p>
                </div>
              </div>

              {inspection.request.tx_hash && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-subtle/40 p-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-muted">Tx Hash</span>
                    <p className="font-mono-tabular break-all text-heading">
                      {inspection.request.tx_hash}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void handleSyncConfirmations(
                          inspection.request!.id,
                          inspection.request!.tx_hash!
                        )
                      }
                    >
                      <Activity className="h-3.5 w-3.5" /> Re-Sync RPC
                    </Button>
                    {inspection.request.explorerTxUrl && (
                      <Button size="sm" variant="secondary" asChild>
                        <a
                          href={inspection.request.explorerTxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Explorer <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {inspection.request.review_notes && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-3 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                  <strong>Flag / Review Note:</strong> {inspection.request.review_notes}
                </div>
              )}

              {inspection.request.status === "Under Review" && (
                <div className="rounded-xl border border-hairline bg-subtle/50 p-4 space-y-3">
                  <p className="font-semibold text-heading">
                    Compliance Review Resolution
                  </p>
                  <Input
                    placeholder="Enter compliance audit justification (min 5 characters)..."
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() =>
                        void handleResolveReview(
                          inspection.request!.id,
                          "credit_verified_amount"
                        )
                      }
                    >
                      Credit Verified On-Chain Amount
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        void handleResolveReview(inspection.request!.id, "mark_failed")
                      }
                    >
                      Mark Failed
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="font-semibold text-heading">Immutable Payment Audit Trail</p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-hairline p-3">
                  {inspection.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-1.5 last:border-0 last:pb-0"
                    >
                      <div>
                        <span className="font-semibold text-heading">{log.event_type}</span>
                        <span className="ml-2 text-muted">[{log.actor_type}]</span>
                        {log.new_status && (
                          <span className="ml-2 text-body">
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
