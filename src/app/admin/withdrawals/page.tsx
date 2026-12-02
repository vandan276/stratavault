"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Coins,
  Download,
  ExternalLink,
  Fuel,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

interface AdminPayoutInfo {
  id: string;
  relayAddress: string | null;
  relayDerivationPath: string | null;
  relayExplorerUrl: string | null;
  masterTxHash: string | null;
  masterTxExplorerUrl: string | null;
  gasTxHash: string | null;
  gasTxExplorerUrl: string | null;
  gasBnbSent: string | null;
  userTxHash: string | null;
  userTxExplorerUrl: string | null;
  confirmations: number;
  requiredConfirmations: number;
  status: string;
  retryCount: number;
  errorLog: string | null;
  lastCheckedAt: string | null;
  bnbReclaimTxHash?: string | null;
  bnbReclaimExplorerUrl?: string | null;
  bnbReclaimedAmount?: string | null;
  bnbReclaimedAt?: string | null;
}

interface AdminWithdrawalRow {
  id: string;
  user_email: string;
  kyc_status: string;
  network: string;
  amount: string;
  fee_amount: string;
  net_amount: string;
  destination_address: string;
  destinationExplorerUrl?: string;
  sanctions_check_status: string;
  risk_score: number;
  status: string;
  tx_hash: string | null;
  explorerTxUrl?: string | null;
  created_at: string;
  payout?: AdminPayoutInfo | null;
  liveRelayBnb?: string | null;
}

interface RelayBnbSummary {
  totalBnbBalance: string;
  addressesWithBnbCount: number;
  reclaimableAddressesCount: number;
  totalScannedAddresses: number;
  estimatedGasFeeBnb: string;
}

interface TreasuryHealth {
  autoWithdrawalEnabled: boolean;
  masterWalletAddress: string | null;
  masterWalletExplorerUrl: string | null;
  masterSignerConfigured: boolean;
  masterSignerSource: string | null;
  masterSignerError: string | null;
  masterUsdtBalance: string | null;
  masterBnbBalance: string | null;
  hotGasAddress: string | null;
  hotGasBnbBalance: string | null;
}

export default function AdminWithdrawalsPage() {
  const [rows, setRows] = useState<AdminWithdrawalRow[]>([]);
  const [treasury, setTreasury] = useState<TreasuryHealth | null>(null);
  const [relayBnbSummary, setRelayBnbSummary] = useState<RelayBnbSummary | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [settleHash, setSettleHash] = useState<Record<string, string>>({});
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reclaimingAll, setReclaimingAll] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/withdrawals", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRows(data.withdrawals ?? []);
        setTreasury(data.treasury ?? null);
        setRelayBnbSummary(data.relayBnbSummary ?? null);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        setMigrationPending(Boolean(data.migrationPending));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/withdrawals", { cache: "no-store" }).then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setRows(data.withdrawals ?? []);
        setTreasury(data.treasury ?? null);
        setRelayBnbSummary(data.relayBnbSummary ?? null);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        setMigrationPending(Boolean(data.migrationPending));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const pendingConfirmationCount = rows.filter(
    (r) => r.status === "Pending" || r.status === "Under Review"
  ).length;

  async function reclaimAllRelayBnb() {
    setReclaimingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reclaim_all_bnb" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bulk relay BNB reclaim failed.");
      } else {
        const s = data.bulkSummary;
        if (s?.errors?.length > 0) {
          setError(`Relay BNB sweep warnings: ${s.errors.join(" | ")}`);
        }
        if (s?.reclaimedCount > 0) {
          setNotice(
            `Reclaimed ${Number(s.totalReclaimedBnb).toFixed(6)} BNB from ${s.reclaimedCount} withdrawal relay address(es) back to Master Wallet!`
          );
        } else {
          setNotice(
            `Scanned ${s?.scannedAddresses ?? 0} withdrawal relay address(es): no leftover BNB above gas fee right now.`
          );
        }
        await load();
      }
    } finally {
      setReclaimingAll(false);
    }
  }

  async function act(payload: Record<string, unknown>, rowId?: string) {
    setError(null);
    setNotice(null);
    if (rowId) setBusyId(rowId);
    try {
      const res = await fetch("/api/admin/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed.");
      } else if (data.action === "reclaim_bnb") {
        const r = data.result;
        if (r?.status === "RECLAIMED") {
          setNotice(
            `Reclaimed ${Number(r.amountReclaimedBnb).toFixed(6)} BNB from relay ${truncateMiddle(r.relayAddress, 7, 5)} back to Master Wallet · TX: ${truncateMiddle(r.txHash, 8, 6)}`
          );
        } else {
          setError(r?.error || `BNB reclaim status: ${r?.status ?? "unknown"}`);
        }
        await load();
      } else if (data.action === "delete") {
        setNotice(`Withdrawal ${String(data.withdrawalId).slice(0, 8)} deleted.`);
        await load();
      } else {
        setNotice(
          `Withdrawal ${String(data.withdrawalId).slice(0, 8)} updated → ${data.payout?.status ?? data.status}${
            data.payout?.errorLog ? ` (${data.payout.errorLog})` : ""
          }.`
        );
        await load();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Withdrawal Management &amp; 2-Hop Payout Engine
          </h1>
          <p className="text-sm text-muted">
            Automated BEP-20 payouts (Master Wallet → Unique HD Relay → Beneficiary), live BscScan
            tracking, and compliance controls.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" variant="outline" asChild>
            <a href="/api/admin/reports?kind=withdrawals&format=csv">
              <Download className="h-4 w-4" /> Export CSV
            </a>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <a href="/api/admin/reports?kind=withdrawals&format=xlsx">
              <Download className="h-4 w-4" /> Export Excel
            </a>
          </Button>
        </div>
      </div>

      {migrationPending && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Migration 0015 Pending
          </AlertTitle>
          <AlertDescription>
            Run{" "}
            <code className="rounded bg-subtle px-1 font-mono-tabular">
              supabase/migrations/0015_bep20_auto_withdrawal_and_otp.sql
            </code>{" "}
            in the Supabase SQL Editor to enable 2-hop relay tracking and Email OTP withdrawals.
          </AlertDescription>
        </Alert>
      )}

      {/* Live Master, Relay Leftover BNB & Hot Gas Wallet Treasury Telemetry */}
      {treasury && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                Master Wallet USDT
              </CardDescription>
              <Coins className="h-4 w-4 text-royal dark:text-gold" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-tabular text-xl font-bold text-royal dark:text-gold">
                {treasury.masterUsdtBalance !== null
                  ? `${formatUsdt(treasury.masterUsdtBalance)} USDT`
                  : "—"}
              </p>
              {treasury.masterWalletAddress && (
                <a
                  href={treasury.masterWalletExplorerUrl ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono-tabular mt-1 inline-flex items-center gap-1 text-[11px] text-muted hover:underline"
                >
                  {truncateMiddle(treasury.masterWalletAddress, 8, 6)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                Master Wallet BNB
              </CardDescription>
              <Fuel className="h-4 w-4 text-royal dark:text-gold" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-tabular text-xl font-bold text-heading">
                {treasury.masterBnbBalance !== null
                  ? `${Number(treasury.masterBnbBalance).toFixed(5)} BNB`
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-muted">Gas for Hop-1 (Master → Relay)</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                Hot Gas Wallet BNB
              </CardDescription>
              <Fuel className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-tabular text-xl font-bold text-heading">
                {treasury.hotGasBnbBalance !== null
                  ? `${Number(treasury.hotGasBnbBalance).toFixed(5)} BNB`
                  : "—"}
              </p>
              <p className="font-mono-tabular mt-1 text-[11px] text-muted">
                {treasury.hotGasAddress
                  ? truncateMiddle(treasury.hotGasAddress, 8, 6)
                  : "Not configured"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                Relay Leftover BNB
              </CardDescription>
              <Fuel className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="font-mono-tabular text-xl font-bold text-royal dark:text-gold">
                {relayBnbSummary
                  ? `${Number(relayBnbSummary.totalBnbBalance).toFixed(5)} BNB`
                  : "0.00000 BNB"}
              </p>
              <p className="text-[11px] text-muted">
                {relayBnbSummary
                  ? `${relayBnbSummary.reclaimableAddressesCount} reclaimable relay(s)`
                  : "Auto-swept daily & on settlement"}
              </p>
              {isSuperAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 w-full text-[11px]"
                  disabled={
                    reclaimingAll ||
                    !relayBnbSummary ||
                    relayBnbSummary.reclaimableAddressesCount === 0
                  }
                  onClick={() => void reclaimAllRelayBnb()}
                >
                  {reclaimingAll ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Fuel className="h-3 w-3" />
                  )}
                  Reclaim All BNB
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                Auto-Payout Signer
              </CardDescription>
              <ShieldCheck className="h-4 w-4 text-royal dark:text-gold" />
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <Badge variant={treasury.masterSignerConfigured ? "verified" : "warning"}>
                  {treasury.masterSignerConfigured ? "Ready" : "Key Needed"}
                </Badge>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                {treasury.masterSignerConfigured
                  ? `Source: ${treasury.masterSignerSource}`
                  : "Set MASTER_WALLET_PRIVATE_KEY in Vercel env"}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {treasury && !treasury.masterSignerConfigured && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Master Wallet Private Key Required for Automated
            Hop-1 Transfers
          </AlertTitle>
          <AlertDescription>
            {treasury.masterSignerError}
          </AlertDescription>
        </Alert>
      )}

      {pendingConfirmationCount > 0 && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" /> {pendingConfirmationCount} Queued Withdrawal
            {pendingConfirmationCount === 1 ? "" : "s"} Pending Dispatch
          </AlertTitle>
          <AlertDescription>
            Verified BEP-20 withdrawals now execute <strong>automatically</strong> without Super
            Admin permission (Master Wallet → Unique Relay → Beneficiary). Any queued or failed
            request below can also be dispatched immediately or cancelled &amp; refunded before
            broadcast.
          </AlertDescription>
        </Alert>
      )}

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

      <Card>
        <CardHeader>
          <CardTitle>Withdrawal &amp; 2-Hop Relay Queue</CardTitle>
          <CardDescription>{rows.length} withdrawal records</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Beneficiary &amp; Relay</TableHead>
                <TableHead>2-Hop TX Trail</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Operations</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => {
                const isBusy = busyId === w.id;
                return (
                  <TableRow key={w.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-heading">{w.user_email}</p>
                      <p className="text-[11px] text-muted">{formatUtcDate(w.created_at)}</p>
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      <p className="font-semibold text-royal dark:text-gold">
                        {formatUsdt(w.net_amount)} USDT
                      </p>
                      <p className="text-[10px] text-muted">{w.network}</p>
                    </TableCell>
                    <TableCell className="text-xs space-y-1">
                      <div>
                        <span className="text-[10px] uppercase text-muted">To: </span>
                        <a
                          href={
                            w.destinationExplorerUrl ||
                            `https://bscscan.com/address/${w.destination_address}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-tabular inline-flex items-center gap-1 text-heading hover:underline"
                        >
                          {truncateMiddle(w.destination_address, 8, 6)}
                          <ExternalLink className="h-3 w-3 text-muted" />
                        </a>
                      </div>
                      {w.payout?.relayAddress && (
                        <div>
                          <span className="text-[10px] uppercase text-muted">Relay: </span>
                          <a
                            href={w.payout.relayExplorerUrl ?? "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono-tabular inline-flex items-center gap-1 text-royal hover:underline dark:text-gold"
                          >
                            {truncateMiddle(w.payout.relayAddress, 7, 5)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <span className="ml-1 font-mono-tabular text-[10px] text-muted">
                            ({w.payout.relayDerivationPath})
                          </span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-[11px] space-y-1">
                      {w.payout?.masterTxExplorerUrl && (
                        <div>
                          <a
                            href={w.payout.masterTxExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-body hover:underline"
                          >
                            Hop 1 (Master): {truncateMiddle(w.payout.masterTxHash!, 6, 4)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                      {w.payout?.gasTxExplorerUrl && (
                        <div>
                          <a
                            href={w.payout.gasTxExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-muted hover:underline"
                          >
                            Gas ({Number(w.payout.gasBnbSent ?? 0).toFixed(5)} BNB)
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                      {w.tx_hash && w.explorerTxUrl ? (
                        <div>
                          <a
                            href={w.explorerTxUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-royal hover:underline dark:text-gold"
                          >
                            Hop 2 (User): {truncateMiddle(w.tx_hash, 6, 4)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-muted">Not broadcast yet</span>
                      )}
                      {w.payout?.bnbReclaimTxHash && w.payout.bnbReclaimExplorerUrl && (
                        <div>
                          <a
                            href={w.payout.bnbReclaimExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                          >
                            Reclaimed {Number(w.payout.bnbReclaimedAmount ?? 0).toFixed(5)} BNB
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                      {w.liveRelayBnb && Number(w.liveRelayBnb) > 0 && (
                        <p className="font-mono-tabular text-[10px] text-amber-600 dark:text-amber-400">
                          Relay BNB: {Number(w.liveRelayBnb).toFixed(5)} BNB
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="space-y-1">
                      <StatusBadge status={w.status} />
                      {w.payout && (
                        <div className="space-y-0.5">
                          <p className="font-mono-tabular text-[10px] font-semibold text-muted">
                            Payout: {w.payout.status} ({w.payout.confirmations}/
                            {w.payout.requiredConfirmations})
                          </p>
                          {w.payout.errorLog && (
                            <p className="max-w-[220px] text-[10px] leading-snug text-red-500">
                              {w.payout.errorLog}
                            </p>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1.5">
                        {/* Pending / Under Review: Strictly Super Admin Confirmation Required */}
                        {(w.status === "Pending" || w.status === "Under Review") && (
                          isSuperAdmin ? (
                            <div className="space-y-1.5">
                              <Input
                                className="h-7 w-48 text-xs"
                                placeholder="Optional review / reject note"
                                value={reasonMap[w.id] ?? ""}
                                onChange={(e) =>
                                  setReasonMap((prev) => ({ ...prev, [w.id]: e.target.value }))
                                }
                              />
                              <div className="flex flex-wrap gap-1.5">
                                <Button
                                  size="sm"
                                  className="h-7 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void act(
                                      {
                                        action: "confirm_and_transfer",
                                        withdrawalId: w.id,
                                        reason:
                                          reasonMap[w.id]?.trim() ||
                                          "Confirmed by Super Admin for 2-hop BEP-20 transfer",
                                      },
                                      w.id
                                    )
                                  }
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Send className="h-3 w-3" />
                                  )}
                                  Confirm &amp; Transfer USDT
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void act(
                                      {
                                        action: "reject",
                                        withdrawalId: w.id,
                                        reason:
                                          reasonMap[w.id]?.trim() ||
                                          "Rejected by Super Admin & refunded to user wallet",
                                      },
                                      w.id
                                    )
                                  }
                                >
                                  Reject &amp; Refund
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <Badge variant="warning" className="text-[10px]">
                              Super Admin confirmation required
                            </Badge>
                          )
                        )}

                        {/* Already Super Admin Confirmed (Approved / Processing): Retry 2-Hop or Poll BscScan */}
                        {(w.status === "Approved" || w.status === "Processing") && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1.5">
                              {!w.tx_hash && isSuperAdmin && (
                                <Button
                                  size="sm"
                                  className="h-7 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void act(
                                      { action: "execute_auto_payout", withdrawalId: w.id },
                                      w.id
                                    )
                                  }
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Send className="h-3 w-3" />
                                  )}
                                  {w.payout?.status === "FAILED"
                                    ? "Retry 2-Hop Transfer"
                                    : "Execute 2-Hop Transfer"}
                                </Button>
                              )}
                              {w.payout && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void act({ action: "check_bscscan", withdrawalId: w.id }, w.id)
                                  }
                                >
                                  <RefreshCw className="h-3 w-3" /> Check BscScan
                                </Button>
                              )}
                              {!w.tx_hash && isSuperAdmin && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void act(
                                      {
                                        action: "reject",
                                        withdrawalId: w.id,
                                        reason:
                                          reasonMap[w.id]?.trim() ||
                                          "Cancelled before broadcast & refunded to user wallet",
                                      },
                                      w.id
                                    )
                                  }
                                >
                                  Cancel &amp; Refund
                                </Button>
                              )}
                            </div>

                            {(w.status === "Approved" ||
                              (w.status === "Processing" && w.payout?.status === "FAILED")) &&
                              isSuperAdmin && (
                                <div className="flex gap-1.5 pt-1">
                                  <Input
                                    className="h-7 w-36 text-xs"
                                    placeholder="Verified payout tx hash"
                                    value={settleHash[w.id] ?? ""}
                                    onChange={(e) =>
                                      setSettleHash((prev) => ({ ...prev, [w.id]: e.target.value }))
                                    }
                                  />
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[11px]"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void act(
                                        {
                                          action: "settle",
                                          withdrawalId: w.id,
                                          mode: "manual_verified_hash",
                                          txHash: settleHash[w.id] ?? "",
                                        },
                                        w.id
                                      )
                                    }
                                  >
                                    Record Tx
                                  </Button>
                                </div>
                              )}
                          </div>
                        )}
                        {/* 1-Click Reclaim Leftover BNB Gas from Unique Relay Wallet back to Master Wallet */}
                        {isSuperAdmin &&
                          w.payout?.relayAddress &&
                          w.liveRelayBnb &&
                          Number(w.liveRelayBnb) >
                            Number(relayBnbSummary?.estimatedGasFeeBnb ?? "0.0000025") &&
                          (w.status === "Completed" || w.status === "Rejected") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              disabled={isBusy}
                              onClick={() =>
                                void act(
                                  { action: "reclaim_bnb", withdrawalId: w.id },
                                  w.id
                                )
                              }
                            >
                              {isBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Fuel className="h-3 w-3" />
                              )}
                              Reclaim BNB ({Number(w.liveRelayBnb).toFixed(5)})
                            </Button>
                          )}
                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-[11px]"
                            disabled={isBusy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete withdrawal record for ${w.user_email} (${formatUsdt(w.net_amount)} USDT)? This cannot be undone.`
                                )
                              ) {
                                void act({ action: "delete", withdrawalId: w.id }, w.id);
                              }
                            }}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Delete
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
