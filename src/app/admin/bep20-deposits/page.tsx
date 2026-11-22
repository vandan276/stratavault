"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Coins,
  KeyRound,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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

interface AdminDepositRow {
  sessionId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRegisteredAt: string;
  addressIndex: number;
  derivationPath: string;
  depositAddress: string;
  expectedAmount: string | null;
  amountDetected: string;
  confirmations: number;
  requiredConfirmations: number;
  status: "AWAITING_PAYMENT" | "DETECTED" | "PAID" | "EXPIRED";
  txHash: string | null;
  blockNumber: number | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  explorerTxUrl: string | null;
  explorerAddressUrl: string;
  bnbReclaimTxHash: string | null;
  bnbReclaimExplorerUrl: string | null;
  bnbReclaimedAmount: string;
  bnbReclaimedAt: string | null;
  sweep: {
    id: string;
    status: "PENDING" | "GAS_FUNDED" | "SWEPT_TO_MASTER" | "FAILED";
    masterWallet: string;
    gasTxHash: string | null;
    gasExplorerUrl: string | null;
    gasBnbSent: string | null;
    sweepTxHash: string | null;
    sweepExplorerUrl: string | null;
    amountUsdt: string;
    retryCount: number;
    errorLog: string | null;
    sweptAt: string | null;
  } | null;
}

interface SummaryMetrics {
  totalDepositedTodayUsdt: string;
  totalSweptToMasterUsdt: string;
  pendingSweepsCount: number;
  totalUniqueAddressesGenerated: number;
}

interface BnbSummaryMetrics {
  totalBnbBalance: string;
  addressesWithBnbCount: number;
  reclaimableAddressesCount: number;
  totalScannedAddresses: number;
  estimatedGasFeeBnb: string;
  balancesBySession: Record<string, string>;
}

export default function AdminBep20DepositsPage() {
  const [summary, setSummary] = useState<SummaryMetrics>({
    totalDepositedTodayUsdt: "0",
    totalSweptToMasterUsdt: "0",
    pendingSweepsCount: 0,
    totalUniqueAddressesGenerated: 0,
  });
  const [bnbSummary, setBnbSummary] = useState<BnbSummaryMetrics>({
    totalBnbBalance: "0",
    addressesWithBnbCount: 0,
    reclaimableAddressesCount: 0,
    totalScannedAddresses: 0,
    estimatedGasFeeBnb: "0.0000024",
    balancesBySession: {},
  });
  const [rows, setRows] = useState<AdminDepositRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [sweepFilter, setSweepFilter] = useState("");
  const [search, setSearch] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [reclaimingId, setReclaimingId] = useState<string | null>(null);
  const [reclaimingAll, setReclaimingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchSuiteData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set("status", statusFilter);
    if (sweepFilter) qs.set("sweepStatus", sweepFilter);
    if (search.trim()) qs.set("search", search.trim());
    const res = await fetch(`/api/v1/admin/deposits?${qs.toString()}`);
    if (!res.ok) return null;
    return (await res.json()) as {
      summary: SummaryMetrics;
      bnbSummary?: BnbSummaryMetrics;
      rows?: AdminDepositRow[];
    };
  }, [statusFilter, sweepFilter, search]);

  const loadSuite = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSuiteData();
      if (data) {
        setSummary(data.summary);
        if (data.bnbSummary) setBnbSummary(data.bnbSummary);
        setRows(data.rows ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [fetchSuiteData]);

  useEffect(() => {
    let active = true;
    fetchSuiteData()
      .then((data) => {
        if (!active || !data) return;
        setSummary(data.summary);
        if (data.bnbSummary) setBnbSummary(data.bnbSummary);
        setRows(data.rows ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSuiteData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void fetchSuiteData().then((data) => {
        if (!data) return;
        setSummary(data.summary);
        if (data.bnbSummary) setBnbSummary(data.bnbSummary);
        setRows(data.rows ?? []);
      });
    }, 10_000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchSuiteData]);

  async function runScanAndSweep() {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/admin/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "scan_and_sweep" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Scan cycle failed.");
      } else {
        const s = data.scanSummary;
        if (s.errors && s.errors.length > 0) {
          setError(`BSC scan warning: ${s.errors.join(" | ")}`);
        }
        setNotice(
          `BSC scan complete: scanned ${s.sessionsScanned} sessions, detected ${s.transfersDetected}, credited ${s.sessionsCredited}, sweeps triggered ${s.sweepsTriggered}.`
        );
        await loadSuite();
      }
    } finally {
      setScanning(false);
    }
  }

  async function settleSession(sessionId: string) {
    setRetryingId(sessionId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/admin/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "settle_session", sessionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Session settlement check failed.");
      } else {
        const s = data.scanSummary;
        if (s.errors && s.errors.length > 0) {
          setError(`Settlement warning: ${s.errors.join(" | ")}`);
        } else if (s.sessionsCredited > 0) {
          setNotice(
            `Deposit detected, credited to user E-Wallet, and ${s.sweepsTriggered > 0 ? "swept to Master Wallet" : "queued for sweep"}!`
          );
        } else if (s.transfersDetected > 0) {
          setNotice("On-chain deposit detected — awaiting 15 BSC confirmations.");
        } else {
          setNotice("Checked BSC Mainnet: 0 USDT currently on this deposit address.");
        }
      }
      await loadSuite();
    } finally {
      setRetryingId(null);
    }
  }

  async function retrySweep(sessionId: string) {
    setRetryingId(sessionId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/v1/admin/deposits/${encodeURIComponent(sessionId)}/retry-sweep`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sweep retry failed.");
      } else if (data.result?.status === "FAILED") {
        setError(`Sweep failed: ${data.result.error || "Check hot gas wallet & RPC"}`);
      } else {
        setNotice(`Sweep status: ${data.result?.status ?? "processed"}.`);
      }
      await loadSuite();
    } finally {
      setRetryingId(null);
    }
  }

  async function reclaimBnb(sessionId: string) {
    setReclaimingId(sessionId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/v1/admin/deposits/${encodeURIComponent(sessionId)}/reclaim-bnb`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "BNB reclaim failed.");
      } else if (data.result?.status === "RECLAIMED") {
        setNotice(
          `Reclaimed ${Number(data.result.amountReclaimedBnb).toFixed(6)} BNB to Master Wallet (${truncateMiddle(data.result.masterWallet, 8, 6)}) · TX: ${truncateMiddle(data.result.txHash, 8, 6)}`
        );
      } else if (data.result?.status === "NO_RECLAIMABLE_BNB") {
        setError(data.result.error || "No reclaimable BNB on this deposit address.");
      } else {
        setError(`BNB reclaim failed: ${data.result?.error || "Unknown error"}`);
      }
      await loadSuite();
    } finally {
      setReclaimingId(null);
    }
  }

  async function reclaimAllBnb() {
    setReclaimingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/admin/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reclaim_all_bnb" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bulk BNB sweep failed.");
      } else {
        const s = data.bulkSummary;
        if (s.errors && s.errors.length > 0) {
          setError(`Bulk BNB sweep warnings: ${s.errors.join(" | ")}`);
        }
        if (s.reclaimedCount > 0) {
          setNotice(
            `Swept ${Number(s.totalReclaimedBnb).toFixed(6)} BNB from ${s.reclaimedCount} unique HD address(es) to Master Wallet!`
          );
        } else {
          setNotice(
            `Scanned ${s.scannedAddresses} unique HD address(es): no reclaimable BNB above gas fee right now.`
          );
        }
      }
      await loadSuite();
    } finally {
      setReclaimingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            BEP-20 Auto-Deposit &amp; Master Sweep Suite
          </h1>
          <p className="text-sm text-muted">
            Monitor 10-minute BIP-44 HD sessions, on-chain BSC proofs, micro-BNB gas funding, and master-wallet sweeps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={autoRefresh ? "secondary" : "outline"}
            onClick={() => setAutoRefresh((v) => !v)}
          >
            <Clock className="h-4 w-4" />
            Auto-Refresh: {autoRefresh ? "ON (10s)" : "OFF"}
          </Button>
          <Button size="sm" onClick={() => void runScanAndSweep()} disabled={scanning}>
            <Zap className={`h-4 w-4 ${scanning ? "animate-pulse" : ""}`} />
            {scanning ? "Scanning BSC..." : "Scan BSC & Sweep Now"}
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

      {/* 5 Summary KPI Cards (including Unique HD Addresses Live BNB Balance & Daily Auto-Sweep) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="border-amber-400/60 bg-amber-50/40 dark:bg-amber-950/15">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Unique Addresses BNB
            </CardDescription>
            <Coins className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="font-mono-tabular text-2xl font-black text-heading">
              {Number(bnbSummary.totalBnbBalance).toFixed(6)} BNB
            </div>
            <p className="mt-1 text-xs text-muted">
              {bnbSummary.addressesWithBnbCount} funded · Auto-transfers daily to Master (12:30 AM IST)
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2.5 w-full text-xs"
              disabled={reclaimingAll || bnbSummary.reclaimableAddressesCount === 0}
              onClick={() => void reclaimAllBnb()}
            >
              <Send className={`h-3.5 w-3.5 ${reclaimingAll ? "animate-pulse" : ""}`} />
              {reclaimingAll
                ? "Sweeping BNB..."
                : bnbSummary.reclaimableAddressesCount > 0
                  ? `Sweep All BNB (${bnbSummary.reclaimableAddressesCount})`
                  : "All BNB Swept"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              USDT Deposited Today
            </CardDescription>
            <Coins className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="font-mono-tabular text-2xl font-black text-heading">
              {formatUsdt(summary.totalDepositedTodayUsdt)} USDT
            </div>
            <p className="mt-1 text-xs text-muted">Confirmed on BSC today (UTC)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Total Swept to Master
            </CardDescription>
            <ShieldCheck className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
          </CardHeader>
          <CardContent>
            <div className="font-mono-tabular text-2xl font-black text-heading">
              {formatUsdt(summary.totalSweptToMasterUsdt)} USDT
            </div>
            <p className="mt-1 text-xs text-muted">Consolidated into Master Treasury</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Pending Sweeps
            </CardDescription>
            <Send className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="font-mono-tabular text-2xl font-black text-heading">
              {summary.pendingSweepsCount}
            </div>
            <p className="mt-1 text-xs text-muted">PENDING / GAS_FUNDED / FAILED</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Unique HD Addresses
            </CardDescription>
            <KeyRound className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
          </CardHeader>
          <CardContent>
            <div className="font-mono-tabular text-2xl font-black text-heading">
              {summary.totalUniqueAddressesGenerated}
            </div>
            <p className="mt-1 text-xs text-muted">Derived via m/44&apos;/60&apos;/0&apos;/0/i</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Live Monitoring Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Deposit Sessions &amp; Auto-Sweep Ledger</CardTitle>
            <CardDescription>
              Full user metadata, expected vs received USDT, BscScan confirmations, gas funding, and master-wallet sweep hashes.
            </CardDescription>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadSuite();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <Select
              className="w-40"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Deposit States</option>
              <option value="AWAITING_PAYMENT">Awaiting Payment</option>
              <option value="DETECTED">Detected</option>
              <option value="PAID">Paid</option>
              <option value="EXPIRED">Expired</option>
            </Select>
            <Select
              className="w-40"
              value={sweepFilter}
              onChange={(e) => setSweepFilter(e.target.value)}
            >
              <option value="">All Sweep States</option>
              <option value="PENDING">Pending</option>
              <option value="GAS_FUNDED">Gas Funded</option>
              <option value="SWEPT_TO_MASTER">Swept to Master</option>
              <option value="FAILED">Failed</option>
            </Select>
            <Input
              className="w-56"
              placeholder="Email, address, TX hash..."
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
              onClick={() => void loadSuite()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </form>
        </CardHeader>

        <CardContent>
          {rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">
              {loading
                ? "Loading BEP-20 deposit sessions..."
                : "No BEP-20 HD deposit sessions recorded yet."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User Details</TableHead>
                    <TableHead>Session &amp; HD Address</TableHead>
                    <TableHead>Expected / Received</TableHead>
                    <TableHead>Timestamps</TableHead>
                    <TableHead>On-Chain Proof</TableHead>
                    <TableHead>Auto-Sweep Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.sessionId}>
                      {/* User Details */}
                      <TableCell className="min-w-[190px] align-top text-xs">
                        <div className="font-semibold text-heading">{r.userName}</div>
                        <div className="text-muted">{r.userEmail}</div>
                        <div className="mt-1 font-mono-tabular text-[11px] text-muted">
                          ID: {truncateMiddle(r.userId, 6, 4)}
                        </div>
                        <div className="text-[11px] text-muted">
                          Joined: {formatUtcDate(r.userRegisteredAt)}
                        </div>
                      </TableCell>

                      {/* Session & Address */}
                      <TableCell className="min-w-[200px] align-top text-xs">
                        <div className="font-mono-tabular text-[11px] text-muted">
                          Session: {truncateMiddle(r.sessionId, 8, 4)}
                        </div>
                        <a
                          href={r.explorerAddressUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                        >
                          {truncateMiddle(r.depositAddress, 8, 6)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                        <div className="mt-0.5 font-mono-tabular text-[11px] text-muted">
                          {r.derivationPath}
                        </div>
                      </TableCell>

                      {/* Amounts & Status */}
                      <TableCell className="min-w-[155px] align-top text-xs">
                        <div className="text-muted">
                          Exp:{" "}
                          <span className="font-mono-tabular font-semibold text-heading">
                            {r.expectedAmount ? `${formatUsdt(r.expectedAmount)} USDT` : "Open"}
                          </span>
                        </div>
                        <div className="mt-0.5 text-muted">
                          Rec:{" "}
                          <span className="font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
                            {formatUsdt(r.amountDetected)} USDT
                          </span>
                        </div>
                        <div className="mt-1.5">
                          <StatusBadge status={r.status} />
                        </div>
                      </TableCell>

                      {/* Timestamps */}
                      <TableCell className="min-w-[180px] align-top text-[11px] text-muted">
                        <div>Created: {formatUtcDate(r.createdAt)}</div>
                        <div>Expires: {formatUtcDate(r.expiresAt)}</div>
                        {r.paidAt && (
                          <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Paid: {formatUtcDate(r.paidAt)}
                          </div>
                        )}
                      </TableCell>

                      {/* On-Chain Proofs */}
                      <TableCell className="min-w-[180px] align-top text-xs">
                        {r.txHash && r.explorerTxUrl ? (
                          <>
                            <a
                              href={r.explorerTxUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                            >
                              {truncateMiddle(r.txHash, 8, 6)}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                            <div className="mt-1 text-[11px] text-muted">
                              Block #{r.blockNumber ?? "—"} • {r.confirmations}/{r.requiredConfirmations} confs
                            </div>
                          </>
                        ) : (
                          <span className="text-muted">No TX detected</span>
                        )}
                      </TableCell>

                      {/* Auto-Sweep Details */}
                      <TableCell className="min-w-[230px] align-top text-xs">
                        {r.sweep ? (
                          <div className="space-y-1">
                            <Badge
                              variant={
                                r.sweep.status === "SWEPT_TO_MASTER"
                                  ? "verified"
                                  : r.sweep.status === "FAILED"
                                    ? "failed"
                                    : "warning"
                              }
                            >
                              {r.sweep.status}
                            </Badge>
                            <div className="font-mono-tabular text-[11px] text-muted">
                              Master: {truncateMiddle(r.sweep.masterWallet, 8, 6)}
                            </div>
                            {r.sweep.gasTxHash && r.sweep.gasExplorerUrl && (
                              <div className="text-[11px]">
                                Gas TX:{" "}
                                <a
                                  href={r.sweep.gasExplorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 font-mono-tabular text-amber-600 hover:underline dark:text-amber-400"
                                >
                                  {truncateMiddle(r.sweep.gasTxHash, 6, 4)}
                                  <ArrowUpRight className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                            {r.sweep.sweepTxHash && r.sweep.sweepExplorerUrl && (
                              <div className="text-[11px]">
                                Sweep TX:{" "}
                                <a
                                  href={r.sweep.sweepExplorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 font-mono-tabular text-emerald-600 hover:underline dark:text-emerald-400"
                                >
                                  {truncateMiddle(r.sweep.sweepTxHash, 6, 4)}
                                  <ArrowUpRight className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                            {r.sweep.errorLog && (
                              <div className="max-w-[220px] truncate text-[11px] text-rose-500" title={r.sweep.errorLog}>
                                {r.sweep.errorLog}
                              </div>
                            )}
                            {r.bnbReclaimTxHash && r.bnbReclaimExplorerUrl && (
                              <div className="text-[11px]">
                                BNB Reclaimed ({Number(r.bnbReclaimedAmount).toFixed(5)}):{" "}
                                <a
                                  href={r.bnbReclaimExplorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 font-mono-tabular text-[#166534] hover:underline dark:text-[#b8f22c]"
                                >
                                  {truncateMiddle(r.bnbReclaimTxHash, 6, 4)}
                                  <ArrowUpRight className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                          </div>
                        ) : r.bnbReclaimTxHash && r.bnbReclaimExplorerUrl ? (
                          <div className="text-[11px]">
                            BNB Reclaimed ({Number(r.bnbReclaimedAmount).toFixed(5)}):{" "}
                            <a
                              href={r.bnbReclaimExplorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 font-mono-tabular text-[#166534] hover:underline dark:text-[#b8f22c]"
                            >
                              {truncateMiddle(r.bnbReclaimTxHash, 6, 4)}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </TableCell>

                      {/* Action */}
                      <TableCell className="align-top text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          {r.status !== "PAID" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={retryingId === r.sessionId || reclaimingId === r.sessionId}
                              onClick={() => void settleSession(r.sessionId)}
                            >
                              <RotateCw
                                className={`h-3.5 w-3.5 ${
                                  retryingId === r.sessionId ? "animate-spin" : ""
                                }`}
                              />
                              Check &amp; Settle
                            </Button>
                          ) : (
                            r.sweep &&
                            r.sweep.status !== "SWEPT_TO_MASTER" && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={retryingId === r.sessionId || reclaimingId === r.sessionId}
                                onClick={() => void retrySweep(r.sessionId)}
                              >
                                <RotateCw
                                  className={`h-3.5 w-3.5 ${
                                    retryingId === r.sessionId ? "animate-spin" : ""
                                  }`}
                                />
                                Sweep USDT
                              </Button>
                            )
                          )}
                          <div className="font-mono-tabular text-[11px] text-muted">
                            BNB:{" "}
                            <span
                              className={
                                Number(bnbSummary.balancesBySession[r.sessionId] ?? 0) > 0
                                  ? "font-bold text-amber-600 dark:text-amber-400"
                                  : ""
                              }
                            >
                              {Number(bnbSummary.balancesBySession[r.sessionId] ?? 0).toFixed(6)}
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={reclaimingId === r.sessionId || retryingId === r.sessionId || reclaimingAll}
                            onClick={() => void reclaimBnb(r.sessionId)}
                            title="Transfer all remaining BNB from this unique HD deposit address to the Master Wallet"
                          >
                            <Coins
                              className={`h-3.5 w-3.5 text-amber-600 dark:text-amber-400 ${
                                reclaimingId === r.sessionId ? "animate-spin" : ""
                              }`}
                            />
                            {reclaimingId === r.sessionId ? "Sending BNB..." : "Reclaim BNB"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
