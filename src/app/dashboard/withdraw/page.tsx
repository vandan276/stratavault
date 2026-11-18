"use client";

import { useEffect, useState } from "react";
import { KeyRound, Plus, ShieldCheck } from "lucide-react";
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

export default function WithdrawPage() {
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [allowlist, setAllowlist] = useState<AllowlistRecord[]>([]);
  const [limits, setLimits] = useState<Record<string, unknown>>({});

  const [network, setNetwork] = useState<"BEP20" | "TRC20">("BEP20");
  const [sourceWallet, setSourceWallet] = useState<"available" | "roi" | "referral">("available");
  const [amount, setAmount] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [totpCode, setTotpCode] = useState("");

  const [newAllowNet, setNewAllowNet] = useState<"BEP20" | "TRC20">("BEP20");
  const [newAllowAddr, setNewAllowAddr] = useState("");
  const [newAllowLabel, setNewAllowLabel] = useState("");
  const [newAllowTotp, setNewAllowTotp] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/withdrawals");
    if (res.ok) {
      const data = await res.json();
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
          totpCode: newAllowTotp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to allowlist address.");
      } else {
        setNotice(`Address ${truncateMiddle(data.address)} allowlisted. Cooling-off period active until ${data.coolingOffUntil}.`);
        setNewAllowAddr("");
        setNewAllowLabel("");
        setNewAllowTotp("");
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
        body: JSON.stringify({ network, amount, destinationAddress, totpCode, sourceWallet }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Withdrawal request rejected.");
      } else {
        setNotice(`Withdrawal ${data.withdrawalId.slice(0, 8)} submitted (${data.status}). Funds reserved in ledger.`);
        setAmount("");
        setTotpCode("");
        await load();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Withdraw USDT</h1>
        <p className="text-sm text-muted">
          Protected by KYC verification, TOTP 2FA, allowlist cooling-off windows, sanctions screening, and admin review.
        </p>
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
              <KeyRound className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Submit Withdrawal Request
            </CardTitle>
            <CardDescription>
              Min: {String(limits.minWithdrawalUsdt ?? "20.00")} USDT · 24h Limit:{" "}
              {String(limits.dailyLimitUsdt ?? "25000.00")} USDT
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleWithdraw} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Source Wallet</Label>
                <Select
                  value={sourceWallet}
                  onChange={(e) =>
                    setSourceWallet(e.target.value as "available" | "roi" | "referral")
                  }
                >
                  <option value="available">Main Available Wallet</option>
                  <option value="roi">ROI Wallet (Yield Distributions)</option>
                  <option value="referral">Referral Wallet (Referral Rewards)</option>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select
                    value={network}
                    onChange={(e) => setNetwork(e.target.value as "BEP20" | "TRC20")}
                  >
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                    <option value="TRC20">TRC20 (TRON)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Amount (USDT)</Label>
                  <Input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="100.00"
                    required
                  />
                </div>
              </div>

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

              <div className="space-y-1.5">
                <Label>6-Digit TOTP Authenticator Code</Label>
                <Input
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                  required
                />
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
              New addresses require TOTP verification and enter a{" "}
              {String(limits.newAllowlistCoolingOffHours ?? 24)}-hour cooling-off lock.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleAllowlist} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select
                    value={newAllowNet}
                    onChange={(e) => setNewAllowNet(e.target.value as "BEP20" | "TRC20")}
                  >
                    <option value="BEP20">BEP20</option>
                    <option value="TRC20">TRC20</option>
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
                  placeholder={newAllowNet === "BEP20" ? "0x..." : "T..."}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>6-Digit TOTP Code</Label>
                <Input
                  value={newAllowTotp}
                  onChange={(e) => setNewAllowTotp(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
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
                  <TableHead>Gross</TableHead>
                  <TableHead>Fee</TableHead>
                  <TableHead>Net Payout</TableHead>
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
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {formatUsdt(wd.fee_amount)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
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
