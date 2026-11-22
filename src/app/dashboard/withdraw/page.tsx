"use client";

import { useEffect, useState } from "react";
import { Award, KeyRound, Lock, Plus, ShieldCheck, Users, Wallet } from "lucide-react";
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
import { formatUtcDate, truncateMiddle } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";
import {
  allowedWithdrawalOptions,
  isAllowedWithdrawalAmount,
} from "@/lib/withdrawals/rules";

interface WithdrawalRecord {
  id: string;
  network: "BEP20" | "TRC20";
  amount: string;
  fee_amount: string;
  net_amount: string;
  destination_address: string;
  status: string;
  rejection_reason: string | null;
  tx_hash: string | null;
  created_at: string;
}

interface AllowlistRecord {
  id: string;
  network: "BEP20" | "TRC20";
  address: string;
  label: string | null;
  cooling_off_until: string | null;
}

interface WalletBalances {
  roiBalance: string;
  referralBalance: string;
  totalWithdrawable: string;
  availableBalance: string;
  investedBalance: string;
  restrictedBalance: string;
}

export default function WithdrawPage() {
  const [balances, setBalances] = useState<WalletBalances>({
    roiBalance: "0",
    referralBalance: "0",
    totalWithdrawable: "0",
    availableBalance: "0",
    investedBalance: "0",
    restrictedBalance: "0",
  });
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [allowlist, setAllowlist] = useState<AllowlistRecord[]>([]);
  const [limits, setLimits] = useState<Record<string, unknown>>({});

  const network = "BEP20" as const;
  const [sourceWallet, setSourceWallet] = useState<"roi" | "referral">("roi");
  const [amount, setAmount] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");

  const newAllowNet = "BEP20" as const;
  const [newAllowAddr, setNewAllowAddr] = useState("");
  const [newAllowLabel, setNewAllowLabel] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/withdrawals");
    if (res.ok) {
      const data = await res.json();
      if (data.balances) setBalances(data.balances);
      setWithdrawals(data.withdrawals);
      setAllowlist(data.allowlistedAddresses);
      setLimits(data.limits);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/withdrawals").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        if (data.balances) setBalances(data.balances);
        setWithdrawals(data.withdrawals);
        setAllowlist(data.allowlistedAddresses);
        setLimits(data.limits);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleAllowlist(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/withdrawals/allowlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          network: newAllowNet,
          address: newAllowAddr,
          label: newAllowLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to allowlist address.");
      } else {
        setNotice(`Address ${truncateMiddle(data.address)} allowlisted. Cooling-off period active until ${data.coolingOffUntil}.`);
        setNewAllowAddr("");
        setNewAllowLabel("");
        await load();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network, amount, destinationAddress, sourceWallet }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Withdrawal request rejected.");
      } else {
        setNotice(`Withdrawal ${data.withdrawalId.slice(0, 8)} submitted (${data.status}). Funds reserved in ledger.`);
        setAmount("");
        await load();
      }
    } finally {
      setLoading(false);
    }
  }

  const selectedWalletBalance =
    sourceWallet === "roi" ? balances.roiBalance : balances.referralBalance;
  const selectedWalletBalanceNum = Number(selectedWalletBalance) || 0;
  const selectedWalletLabel =
    sourceWallet === "roi" ? "ROI Wallet (Trading Profits)" : "Referral Wallet (Team Rewards)";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Withdraw USDT</h1>
        <p className="text-sm text-muted">
          Withdraw profits from your ROI or Referral wallet directly to your saved BEP20 (BNB Smart Chain) address.
        </p>
      </div>

      {/* Live USDT Wallet Balances by Account */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setSourceWallet("roi");
            setAmount("");
          }}
          className={`cursor-pointer rounded-2xl border p-4 text-left transition-all ${
            sourceWallet === "roi"
              ? "paynx-lime-card"
              : "fintech-card hover:border-[#166534]/40 dark:hover:border-[#b8f22c]/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                sourceWallet === "roi"
                  ? "text-[#0d3116]"
                  : "text-[#166534] dark:text-[#b8f22c]"
              }`}
            >
              ROI Wallet · Withdrawable
            </span>
            <Award
              className={`h-4 w-4 ${
                sourceWallet === "roi"
                  ? "text-[#091a07]"
                  : "text-[#166534] dark:text-[#b8f22c]"
              }`}
            />
          </div>
          <p
            className={`font-mono-tabular mt-2 text-2xl font-extrabold ${
              sourceWallet === "roi" ? "text-[#091a07]" : "text-heading"
            }`}
          >
            {formatUsdt(balances.roiBalance)} USDT
          </p>
          <p
            className={`mt-1 text-[11px] ${
              sourceWallet === "roi" ? "font-semibold text-[#0d3116]/80" : "text-muted"
            }`}
          >
            {sourceWallet === "roi" ? "Selected for withdrawal" : "Click to withdraw from ROI"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSourceWallet("referral");
            setAmount("");
          }}
          className={`cursor-pointer rounded-2xl border p-4 text-left transition-all ${
            sourceWallet === "referral"
              ? "paynx-lime-card"
              : "fintech-card hover:border-[#166534]/40 dark:hover:border-[#b8f22c]/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                sourceWallet === "referral"
                  ? "text-[#0d3116]"
                  : "text-[#166534] dark:text-[#b8f22c]"
              }`}
            >
              Referral Wallet · Withdrawable
            </span>
            <Users
              className={`h-4 w-4 ${
                sourceWallet === "referral"
                  ? "text-[#091a07]"
                  : "text-[#166534] dark:text-[#b8f22c]"
              }`}
            />
          </div>
          <p
            className={`font-mono-tabular mt-2 text-2xl font-extrabold ${
              sourceWallet === "referral" ? "text-[#091a07]" : "text-heading"
            }`}
          >
            {formatUsdt(balances.referralBalance)} USDT
          </p>
          <p
            className={`mt-1 text-[11px] ${
              sourceWallet === "referral" ? "font-semibold text-[#0d3116]/80" : "text-muted"
            }`}
          >
            {sourceWallet === "referral"
              ? "Selected for withdrawal"
              : "Click to withdraw from Referral"}
          </p>
        </button>

        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Main Wallet (Deposits)
            </span>
            <Wallet className="h-4 w-4 text-muted" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-heading">
            {formatUsdt(balances.availableBalance)} USDT
          </p>
          <p className="mt-1 text-[11px] text-muted">For investing only (non-refundable)</p>
        </div>

        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Active Invested / Reserved
            </span>
            <Lock className="h-4 w-4 text-muted" />
          </div>
          <p className="font-mono-tabular mt-2 text-2xl font-bold text-heading">
            {formatUsdt(balances.investedBalance)} USDT
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Reserved pending withdrawal: {formatUsdt(balances.restrictedBalance)} USDT
          </p>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              Submit Withdrawal Request
            </CardTitle>
            <CardDescription>
              Min: 10 USDT · Steps: 10, 20 … 100, 200 … 1000, 2000 … · 24h Limit:{" "}
              {String(limits.dailyLimitUsdt ?? "25000.00")} USDT
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleWithdraw} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Withdraw From</Label>
                <Select
                  value={sourceWallet}
                  onChange={(e) => {
                    setSourceWallet(e.target.value as "roi" | "referral");
                    setAmount("");
                  }}
                >
                  <option value="roi">
                    ROI Wallet (Trading Profits) — {formatUsdt(balances.roiBalance)} USDT available
                  </option>
                  <option value="referral">
                    Referral Wallet (Team Rewards) — {formatUsdt(balances.referralBalance)} USDT available
                  </option>
                </Select>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle/60 px-3 py-2 text-xs">
                  <span className="text-muted">
                    Selected: <strong className="text-heading">{selectedWalletLabel}</strong>
                  </span>
                  <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                    {formatUsdt(selectedWalletBalance)} USDT available
                  </span>
                </div>
                {selectedWalletBalanceNum < 10 ? (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Your {sourceWallet === "roi" ? "ROI Wallet" : "Referral Wallet"} currently has{" "}
                    <strong>{formatUsdt(selectedWalletBalance)} USDT</strong>. Minimum withdrawal is{" "}
                    <strong>10.00 USDT</strong>.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted">
                    Deposits are non-refundable — only your profits can be withdrawn.
                  </p>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select value={network} disabled>
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Amount (USDT)</Label>
                  <Select value={amount} onChange={(e) => setAmount(e.target.value)} required>
                    <option value="">Choose amount...</option>
                    {allowedWithdrawalOptions(100000).map((v) => {
                      const affordable = v <= selectedWalletBalanceNum;
                      return (
                        <option key={v} value={String(v)} disabled={!affordable}>
                          {v.toLocaleString()} USDT{affordable ? "" : " (Insufficient balance)"}
                        </option>
                      );
                    })}
                  </Select>
                </div>
              </div>

              {amount && isAllowedWithdrawalAmount(amount) && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                  Withdrawal amount: <strong>{Number(amount).toLocaleString()} USDT</strong> · You receive:{" "}
                  <strong>{Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT</strong>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Allowlisted Destination Address</Label>
                {allowlist.filter((a) => a.network === network).length > 0 ? (
                  <Select
                    value={destinationAddress}
                    onChange={(e) => setDestinationAddress(e.target.value)}
                    required
                  >
                    <option value="">Choose allowlisted address...</option>
                    {allowlist
                      .filter((a) => a.network === network)
                      .map((a) => (
                        <option key={a.id} value={a.address}>
                          {a.label ?? "Wallet"} — {a.address}
                        </option>
                      ))}
                  </Select>
                ) : (
                  <Input
                    value={destinationAddress}
                    onChange={(e) => setDestinationAddress(e.target.value)}
                    placeholder="Allowlist a destination wallet on the right first"
                    required
                  />
                )}
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                Submit Withdrawal for Review
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              Allowlist Withdrawal Address
            </CardTitle>
            <CardDescription>
              New addresses enter a{" "}
              {String(limits.newAllowlistCoolingOffHours ?? 24)}-hour cooling-off lock.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleAllowlist} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select value={newAllowNet} disabled>
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Label</Label>
                  <Input
                    value={newAllowLabel}
                    onChange={(e) => setNewAllowLabel(e.target.value)}
                    placeholder="Ledger Cold Vault"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Destination Address</Label>
                <Input
                  value={newAllowAddr}
                  onChange={(e) => setNewAllowAddr(e.target.value)}
                  placeholder="0x... (BEP20 BNB Smart Chain address)"
                  required
                />
              </div>
              <Button type="submit" variant="secondary" size="sm" disabled={loading}>
                <Plus className="h-4 w-4" /> Register Allowlisted Address
              </Button>
            </form>

            {allowlist.length > 0 && (
              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-xs font-semibold text-body">Registered Addresses</p>
                {allowlist.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/60 p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-heading">
                        {a.label} ({a.network})
                      </p>
                      <p className="font-mono-tabular text-muted">
                        {truncateMiddle(a.address, 10, 8)}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {a.cooling_off_until && new Date(a.cooling_off_until) > new Date()
                        ? "Cooling-off"
                        : "Ready"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Withdrawal Request History</CardTitle>
        </CardHeader>
        <CardContent>
          {withdrawals.length === 0 ? (
            <p className="text-sm text-muted">No withdrawal requests submitted yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Network</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>You Receive</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead>Tx Hash</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withdrawals.map((wd) => (
                  <TableRow key={wd.id}>
                    <TableCell className="text-xs font-medium text-heading">{wd.network}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {formatUsdt(wd.amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(wd.net_amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-body">
                      {truncateMiddle(wd.destination_address, 8, 6)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {wd.tx_hash ? truncateMiddle(wd.tx_hash, 8, 6) : "—"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={wd.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(wd.created_at)}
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
