"use client";

import { useEffect, useState } from "react";
import { Check, Copy, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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

interface NetworkCfg {
  enabled: boolean;
  depositAddress: string;
  depositAddressConfigured: boolean;
  contractAddress: string;
  requiredConfirmations: number;
}

interface DepositRecord {
  id: string;
  currency: string;
  network: "BEP20" | "TRC20";
  expected_amount: string | null;
  received_amount: string | null;
  deposit_address: string;
  token_contract_address: string;
  tx_hash: string | null;
  confirmations: number;
  required_confirmations: number;
  status: string;
  discrepancy_type: string;
  created_at: string;
}

export default function DepositPage() {
  const [network, setNetwork] = useState<"BEP20" | "TRC20">("BEP20");
  const [expectedAmount, setExpectedAmount] = useState("");
  const [networks, setNetworks] = useState<{ BEP20: NetworkCfg; TRC20: NetworkCfg } | null>(null);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [activeDeposit, setActiveDeposit] = useState<{
    depositId: string;
    depositAddress: string;
    tokenContractAddress: string;
    requiredConfirmations: number;
  } | null>(null);
  const [txHashInput, setTxHashInput] = useState("");
  const [selectedDepositId, setSelectedDepositId] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadDeposits() {
    const res = await fetch("/api/deposits");
    if (res.ok) {
      const data = await res.json();
      setNetworks(data.networks);
      setDeposits(data.deposits);
      if (data.deposits[0] && !selectedDepositId) {
        setSelectedDepositId(data.deposits[0].id);
      }
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/deposits").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setNetworks(data.networks);
        setDeposits(data.deposits);
        if (data.deposits[0]) setSelectedDepositId(data.deposits[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleInitiate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network, expectedAmount }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to initiate deposit.");
        return;
      }
      setActiveDeposit(data);
      setSelectedDepositId(data.depositId);
      setNotice(`Deposit session ${data.depositId.slice(0, 8)} initiated. Send USDT on ${network} only.`);
      await loadDeposits();
    } catch {
      setError("Network error while initiating deposit.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyTx(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDepositId) {
      setError("Select or initiate a deposit session first.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/deposits/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositId: selectedDepositId, txHash: txHashInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification check failed.");
      } else {
        setNotice(`On-chain status: ${data.status}${data.confirmations !== undefined ? ` (${data.confirmations} confirmations)` : ""}`);
        setTxHashInput("");
        await loadDeposits();
      }
    } catch {
      setError("Network error while verifying transaction on-chain.");
    } finally {
      setLoading(false);
    }
  }

  function copyAddress(addr: string) {
    void navigator.clipboard.writeText(addr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const currentNetCfg = networks?.[network];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Deposit USDT</h1>
          <p className="text-sm text-muted">
            Independent on-chain verification on BEP20 (BNB Smart Chain) and TRC20 (TRON).
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={loadDeposits}>
          <RefreshCw className="h-4 w-4" /> Refresh Confirmations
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

      {currentNetCfg && !currentNetCfg.depositAddressConfigured && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> Treasury Deposit Address Not Configured for {network}
          </AlertTitle>
          <AlertDescription>
            Set <code className="rounded bg-subtle px-1 font-mono-tabular">TREASURY_DEPOSIT_ADDRESS_{network}</code> in environment
            configuration or configure the network deposit address in Super Admin Platform Settings before accepting live transfers.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>1. Select Asset &amp; Network</CardTitle>
            <CardDescription>
              Verify token contract and network prior to initiating any blockchain transfer.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleInitiate} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Asset</Label>
                  <Input value="USDT (Tether)" disabled />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="network">Blockchain Network</Label>
                  <Select
                    id="network"
                    value={network}
                    onChange={(e) => setNetwork(e.target.value as "BEP20" | "TRC20")}
                  >
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                    <option value="TRC20">TRC20 (TRON Network)</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="expectedAmount">Expected Amount (Optional, USDT)</Label>
                <Input
                  id="expectedAmount"
                  value={expectedAmount}
                  onChange={(e) => setExpectedAmount(e.target.value)}
                  placeholder="e.g. 500.00"
                />
              </div>

              {currentNetCfg && (
                <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted">Official USDT Contract</span>
                    <span className="font-mono-tabular text-heading">
                      {truncateMiddle(currentNetCfg.contractAddress, 10, 8)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Required Confirmations</span>
                    <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                      {currentNetCfg.requiredConfirmations} blocks
                    </span>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={loading || !currentNetCfg?.depositAddressConfigured}
              >
                Generate / Initiate Deposit Session
              </Button>
            </form>

            {activeDeposit && (
              <div className="rounded-xl border border-blue-600/25 bg-blue-50/70 p-4 space-y-2 dark:border-blue-500/30 dark:bg-blue-500/5">
                <div className="flex items-center justify-between">
                  <Badge variant="default">Verified Deposit Address</Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyAddress(activeDeposit.depositAddress)}
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <p className="font-mono-tabular break-all text-xs font-medium text-heading">
                  {activeDeposit.depositAddress}
                </p>
                <p className="text-[11px] text-muted">
                  Contract: <span className="font-mono-tabular">{activeDeposit.tokenContractAddress}</span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              2. Independent Blockchain Verification
            </CardTitle>
            <CardDescription>
              Submit a transaction hash to trigger live RPC inspection. Amounts and
              confirmations are read exclusively from the blockchain node.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleVerifyTx} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="depositId">Deposit Session</Label>
                <Select
                  id="depositId"
                  value={selectedDepositId}
                  onChange={(e) => setSelectedDepositId(e.target.value)}
                >
                  <option value="">Select deposit session...</option>
                  {deposits
                    .filter((d) => d.status !== "Credited" && d.status !== "Failed")
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.network} · {d.id.slice(0, 8)} · {d.status}
                      </option>
                    ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="txHash">Blockchain Transaction Hash</Label>
                <Input
                  id="txHash"
                  value={txHashInput}
                  onChange={(e) => setTxHashInput(e.target.value)}
                  placeholder="0x... (BEP20) or 64-char hex (TRC20)"
                  required
                />
              </div>

              <Button type="submit" variant="secondary" className="w-full" disabled={loading}>
                {loading ? "Querying Blockchain Node..." : "Verify Transaction On-Chain"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Deposit History &amp; Confirmation Tracking</CardTitle>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted">No deposit records yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Network</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead>Verified Amount</TableHead>
                  <TableHead>Tx Hash</TableHead>
                  <TableHead>Confirmations</TableHead>
                  <TableHead>Discrepancy</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deposits.map((dep) => (
                  <TableRow key={dep.id}>
                    <TableCell className="text-xs font-medium text-heading">{dep.network}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {dep.expected_amount ? `${formatUsdt(dep.expected_amount)} USDT` : "Open"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {dep.received_amount ? `${formatUsdt(dep.received_amount)} USDT` : "—"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-body">
                      {dep.tx_hash ? truncateMiddle(dep.tx_hash, 8, 8) : "Awaiting tx"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {dep.confirmations}/{dep.required_confirmations}
                    </TableCell>
                    <TableCell className="text-xs capitalize text-muted">
                      {dep.discrepancy_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={dep.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted">
                      {formatUtcDate(dep.created_at)}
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
