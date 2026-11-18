"use client";

import { useEffect, useState } from "react";
import { Activity, CheckCircle2, Network, Play, PlusCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate } from "@/lib/utils";

interface NetworkDetail {
  code: "BEP20" | "TRC20";
  name: string;
  chainId: number;
  isTestnet: boolean;
  nativeSymbol: string;
  rpcUrl: string;
  rpcFallbackUrl: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  requiredConfirmations: number;
  scanBatchSize: number;
  reorgRollbackBlocks: number;
  treasuryAddress: string;
  hdXpub: string;
  hdEnabled: boolean;
  custodyPoolAvailable: number;
  healthStatus: string;
  lastHealthCheckAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  isActive: boolean;
  token: {
    symbol: string;
    name: string;
    contractAddress: string;
    decimals: number;
    minDeposit: string;
    maxDeposit: string;
    underpaymentTolerance: string;
    minWithdrawal: string;
    maxWithdrawal: string;
    withdrawalFee: string;
  };
  checkpoint: {
    lastScannedBlock: number;
    latestChainBlock: number;
    reorgRollbackCount: number;
    status: string;
    lastScanAt: string | null;
    lastError: string | null;
  };
}

interface NetworkLogRow {
  id: number;
  network_code: string;
  log_type: string;
  severity: string;
  block_number: string | null;
  latency_ms: number | null;
  message: string;
  created_at: string;
}

export default function AdminNetworksPage() {
  const [networks, setNetworks] = useState<{
    BEP20: NetworkDetail;
    TRC20: NetworkDetail;
  } | null>(null);
  const [logs, setLogs] = useState<NetworkLogRow[]>([]);
  const [selected, setSelected] = useState<"BEP20" | "TRC20">("BEP20");
  const [form, setForm] = useState({
    name: "",
    chainId: 56,
    isTestnet: false,
    rpcUrl: "",
    rpcFallbackUrl: "",
    explorerTxUrl: "",
    explorerAddressUrl: "",
    contractAddress: "",
    requiredConfirmations: 15,
    scanBatchSize: 50,
    reorgRollbackBlocks: 6,
    treasuryAddress: "",
    hdXpub: "",
    minDeposit: "10",
    maxDeposit: "1000000",
    underpaymentTolerance: "0.5",
    minWithdrawal: "20",
    maxWithdrawal: "500000",
    withdrawalFee: "1",
    isActive: true,
    reason: "",
  });
  const [poolText, setPoolText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function syncFormFromNet(cfg: NetworkDetail) {
    setForm({
      name: cfg.name,
      chainId: cfg.chainId,
      isTestnet: cfg.isTestnet,
      rpcUrl: cfg.rpcUrl,
      rpcFallbackUrl: cfg.rpcFallbackUrl,
      explorerTxUrl: cfg.explorerTxUrl,
      explorerAddressUrl: cfg.explorerAddressUrl,
      contractAddress: cfg.token.contractAddress,
      requiredConfirmations: cfg.requiredConfirmations,
      scanBatchSize: cfg.scanBatchSize,
      reorgRollbackBlocks: cfg.reorgRollbackBlocks,
      treasuryAddress: cfg.treasuryAddress,
      hdXpub: cfg.hdXpub,
      minDeposit: cfg.token.minDeposit,
      maxDeposit: cfg.token.maxDeposit,
      underpaymentTolerance: cfg.token.underpaymentTolerance,
      minWithdrawal: cfg.token.minWithdrawal,
      maxWithdrawal: cfg.token.maxWithdrawal,
      withdrawalFee: cfg.token.withdrawalFee,
      isActive: cfg.isActive,
      reason: "",
    });
  }

  async function load(pick?: "BEP20" | "TRC20") {
    const res = await fetch("/api/admin/networks");
    if (res.ok) {
      const data = await res.json();
      setNetworks(data.networks);
      setLogs(data.logs ?? []);
      const target = pick ?? selected;
      if (data.networks?.[target]) {
        syncFormFromNet(data.networks[target]);
      }
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/networks").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setNetworks(data.networks);
        setLogs(data.logs ?? []);
        if (data.networks?.BEP20) {
          const cfg = data.networks.BEP20 as NetworkDetail;
          setForm({
            name: cfg.name,
            chainId: cfg.chainId,
            isTestnet: cfg.isTestnet,
            rpcUrl: cfg.rpcUrl,
            rpcFallbackUrl: cfg.rpcFallbackUrl,
            explorerTxUrl: cfg.explorerTxUrl,
            explorerAddressUrl: cfg.explorerAddressUrl,
            contractAddress: cfg.token.contractAddress,
            requiredConfirmations: cfg.requiredConfirmations,
            scanBatchSize: cfg.scanBatchSize,
            reorgRollbackBlocks: cfg.reorgRollbackBlocks,
            treasuryAddress: cfg.treasuryAddress,
            hdXpub: cfg.hdXpub,
            minDeposit: cfg.token.minDeposit,
            maxDeposit: cfg.token.maxDeposit,
            underpaymentTolerance: cfg.token.underpaymentTolerance,
            minWithdrawal: cfg.token.minWithdrawal,
            maxWithdrawal: cfg.token.maxWithdrawal,
            withdrawalFee: cfg.token.withdrawalFee,
            isActive: cfg.isActive,
            reason: "",
          });
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function handleSelectTab(code: "BEP20" | "TRC20") {
    setSelected(code);
    if (networks?.[code]) {
      syncFormFromNet(networks[code]);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/networks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_network",
          networkCode: selected,
          ...form,
          reason: form.reason.trim() || `Updated ${selected} gateway infrastructure parameters.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save network configuration.");
        return;
      }
      setNotice(`${selected} gateway settings saved cleanly.`);
      await load(selected);
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(action: "health_check" | "run_scan", code: "BEP20" | "TRC20") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/networks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, networkCode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `${action} failed.`);
        return;
      }
      if (action === "health_check") {
        setNotice(
          `${code} RPC Probe: ${data.healthStatus} · Block #${data.blockNumber} · ${data.latencyMs}ms${data.error ? ` (${data.error})` : ""}`
        );
      } else {
        setNotice(
          `${code} Listener Scan: ${data.error ? `Error: ${data.error}` : `Blocks ${data.fromBlock}..${data.scannedToBlock} (${data.detectedCount} detected, ${data.latencyMs}ms)`}`
        );
      }
      await load(selected);
    } finally {
      setBusy(false);
    }
  }

  async function handleImportPool(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/networks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import_custody_pool",
          networkCode: selected,
          addressesText: poolText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to import custody pool addresses.");
        return;
      }
      setNotice(`Imported ${data.added} new custody pool address(es) on ${selected} (${data.skipped} skipped).`);
      setPoolText("");
      await load(selected);
    } finally {
      setBusy(false);
    }
  }

  const activeCfg = networks?.[selected];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Blockchain Network &amp; Custody Management
          </h1>
          <p className="text-sm text-muted">
            Configure RPC endpoints, verified USDT token contracts, confirmation thresholds, non-custodial HD XPUB derivation, and listener checkpoints.
          </p>
        </div>
        <div className="flex gap-2">
          {(["BEP20", "TRC20"] as const).map((code) => (
            <Button
              key={code}
              size="sm"
              variant={selected === code ? "default" : "outline"}
              onClick={() => handleSelectTab(code)}
            >
              <Network className="h-4 w-4" /> {code}
            </Button>
          ))}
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

      {/* Node Health & Block Checkpoint Summary */}
      {activeCfg && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Node Health
              </span>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between">
                <StatusBadge status={activeCfg.healthStatus} />
                <span className="font-mono-tabular text-xs text-muted">
                  {activeCfg.lastLatencyMs !== null ? `${activeCfg.lastLatencyMs} ms` : "—"}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() => void handleAction("health_check", selected)}
                disabled={busy}
              >
                <Activity className="h-3.5 w-3.5" /> Test RPC Health
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Block Scanner Checkpoint
              </span>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="font-mono-tabular text-lg font-bold text-heading">
                #{activeCfg.checkpoint.lastScannedBlock.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted">
                Head: #{activeCfg.checkpoint.latestChainBlock.toLocaleString()} · Reorgs:{" "}
                {activeCfg.checkpoint.reorgRollbackCount}
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => void handleAction("run_scan", selected)}
                disabled={busy}
              >
                <Play className="h-3.5 w-3.5" /> Scan Blocks Now
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Custody Address Mode
              </span>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <Badge variant={activeCfg.hdEnabled ? "verified" : "warning"}>
                {activeCfg.hdEnabled ? "HD XPUB Per-User Active" : "Pool / Treasury Mode"}
              </Badge>
              <p className="text-muted">
                Custody pool free: <strong>{activeCfg.custodyPoolAvailable}</strong> addresses
              </p>
              <p className="text-[11px] text-muted">
                Private keys are never persisted in database records.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Gateway Policy
              </span>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span>Chain Active</span>
                <StatusBadge status={activeCfg.isActive ? "Active" : "Suspended"} />
              </div>
              <p className="font-mono-tabular text-body">
                Confirmations: {activeCfg.requiredConfirmations} blocks
              </p>
              <p className="font-mono-tabular text-body">
                Mode: {activeCfg.isTestnet ? "Testnet" : "Mainnet"}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Network & Token Contract Configuration Form */}
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>{selected} Gateway &amp; Token Contract Settings</CardTitle>
            <CardDescription>
              All configuration edits are audit-logged. Only public keys (`xpub`/`tpub`) and public deposit addresses are permitted.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Display Name</Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Verified USDT Token Contract</Label>
                  <Input
                    value={form.contractAddress}
                    onChange={(e) => setForm((f) => ({ ...f, contractAddress: e.target.value }))}
                    className="font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Primary RPC Endpoint</Label>
                  <Input
                    value={form.rpcUrl}
                    onChange={(e) => setForm((f) => ({ ...f, rpcUrl: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Fallback RPC Endpoint</Label>
                  <Input
                    value={form.rpcFallbackUrl}
                    onChange={(e) => setForm((f) => ({ ...f, rpcFallbackUrl: e.target.value }))}
                    placeholder="Optional failover node URL"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Required Confirmations</Label>
                  <Input
                    type="number"
                    value={form.requiredConfirmations}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, requiredConfirmations: Number(e.target.value) }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Block Scan Batch Size</Label>
                  <Input
                    type="number"
                    value={form.scanBatchSize}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, scanBatchSize: Number(e.target.value) }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Min / Max Deposit (USDT)</Label>
                  <div className="flex gap-2">
                    <Input
                      value={form.minDeposit}
                      onChange={(e) => setForm((f) => ({ ...f, minDeposit: e.target.value }))}
                      placeholder="Min"
                    />
                    <Input
                      value={form.maxDeposit}
                      onChange={(e) => setForm((f) => ({ ...f, maxDeposit: e.target.value }))}
                      placeholder="Max"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Withdrawal Fee / Underpayment Tolerance</Label>
                  <div className="flex gap-2">
                    <Input
                      value={form.withdrawalFee}
                      onChange={(e) => setForm((f) => ({ ...f, withdrawalFee: e.target.value }))}
                      placeholder="Fee USDT"
                    />
                    <Input
                      value={form.underpaymentTolerance}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, underpaymentTolerance: e.target.value }))
                      }
                      placeholder="Tolerance"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Treasury Deposit Fallback Address</Label>
                  <Input
                    value={form.treasuryAddress}
                    onChange={(e) => setForm((f) => ({ ...f, treasuryAddress: e.target.value }))}
                    placeholder={selected === "BEP20" ? "0x..." : "T..."}
                    className="font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Non-Custodial HD XPUB (Unique User Addresses)</Label>
                  <Input
                    value={form.hdXpub}
                    onChange={(e) => setForm((f) => ({ ...f, hdXpub: e.target.value }))}
                    placeholder="xpub... (never enter private keys)"
                    className="font-mono-tabular"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 rounded-xl border border-hairline bg-subtle/40 px-4 py-3 text-xs">
                <label className="flex items-center gap-2 font-medium text-heading">
                  <Switch
                    checked={form.isActive}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
                  />
                  Network Enabled for Deposits &amp; Withdrawals
                </label>
                <label className="flex items-center gap-2 font-medium text-heading">
                  <Switch
                    checked={form.isTestnet}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, isTestnet: v }))}
                  />
                  Testnet Mode (BSC Testnet / TRON Nile)
                </label>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Input
                  placeholder="Change justification for audit log..."
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                />
                <Button type="submit" disabled={busy}>
                  <CheckCircle2 className="h-4 w-4" /> Save {selected} Configuration
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Bulk Import Custody Pool Addresses */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PlusCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Import Custody Address Pool
            </CardTitle>
            <CardDescription>
              Pre-load public {selected} deposit addresses generated offline by an HSM/hardware wallet for unique per-user allocation when HD XPUB is unused.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleImportPool} className="space-y-3">
              <textarea
                rows={8}
                className="w-full rounded-xl border border-hairline bg-subtle/40 p-3 font-mono-tabular text-xs text-heading focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                placeholder={
                  selected === "BEP20"
                    ? "0x...\n0x... (one address per line)"
                    : "T...\nT... (one address per line)"
                }
                value={poolText}
                onChange={(e) => setPoolText(e.target.value)}
              />
              <Button type="submit" variant="secondary" className="w-full" disabled={busy}>
                Import Public Addresses ({selected})
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Listener & RPC Operational Telemetry Feed */}
      <Card>
        <CardHeader>
          <CardTitle>Blockchain Listener &amp; RPC Health Logs</CardTitle>
          <CardDescription>Real-time telemetry from block scanning, reorgs, and RPC failover checks.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Chain</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Block</TableHead>
                <TableHead>Latency</TableHead>
                <TableHead>Message</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="text-xs text-muted">{formatUtcDate(log.created_at)}</TableCell>
                  <TableCell className="text-xs font-semibold text-heading">{log.network_code}</TableCell>
                  <TableCell className="text-xs text-body">{log.log_type}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        log.severity === "error" || log.severity === "critical"
                          ? "failed"
                          : log.severity === "warn"
                          ? "warning"
                          : "verified"
                      }
                    >
                      {log.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">{log.block_number ?? "—"}</TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {log.latency_ms !== null ? `${log.latency_ms}ms` : "—"}
                  </TableCell>
                  <TableCell className="max-w-md text-xs text-body">{log.message}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
