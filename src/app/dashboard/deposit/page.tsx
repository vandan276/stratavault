"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  History,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Bep20AutoDepositPanel } from "@/components/deposit/Bep20AutoDepositPanel";

interface GatewayNetworkCfg {
  code: "BEP20" | "TRC20";
  name: string;
  isTestnet: boolean;
  enabled: boolean;
  depositAddress: string;
  depositAddressConfigured: boolean;
  hdEnabled: boolean;
  contractAddress: string;
  decimals: number;
  requiredConfirmations: number;
  minDeposit: string;
  maxDeposit: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  healthStatus: string;
}

interface GatewayDepositRecord {
  id: string;
  payment_reference: string;
  currency: string;
  network: "BEP20" | "TRC20";
  network_code: "BEP20" | "TRC20";
  expected_amount: string | null;
  received_amount: string | null;
  deposit_address: string;
  token_contract: string;
  tx_hash: string | null;
  confirmations: number;
  required_confirmations: number;
  status: string;
  discrepancy_type: string;
  reorg_detected: boolean;
  expires_at: string;
  created_at: string;
  explorerTxUrl: string | null;
  explorerAddressUrl: string | null;
}

interface ActiveInvoice {
  requestId: string;
  paymentReference: string;
  network: "BEP20" | "TRC20";
  currency: string;
  status: string;
  depositAddress: string;
  addressSource?: string;
  derivationPath?: string | null;
  isUniquePerUser?: boolean;
  tokenContractAddress: string;
  requiredConfirmations: number;
  confirmations?: number;
  expectedAmount: string | null;
  receivedAmount?: string | null;
  expiresAt: string;
  explorerAddressUrl?: string | null;
  explorerTxUrl?: string | null;
  txHash?: string | null;
  qrDataUrl: string;
}

export default function DepositPage() {
  const [network, setNetwork] = useState<"BEP20" | "TRC20">("BEP20");
  const [expectedAmount, setExpectedAmount] = useState("100.00");
  const [networks, setNetworks] = useState<{
    BEP20: GatewayNetworkCfg;
    TRC20: GatewayNetworkCfg;
  } | null>(null);
  const [deposits, setDeposits] = useState<GatewayDepositRecord[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<ActiveInvoice | null>(null);
  const [txHashInput, setTxHashInput] = useState("");
  const [copiedField, setCopiedField] = useState<"address" | "reference" | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async (keepInvoice = true) => {
    const res = await fetch("/api/deposits");
    if (!res.ok) return;
    const data = await res.json();
    setNetworks(data.networks);
    setDeposits(data.deposits);

    if (!keepInvoice || !activeInvoice) {
      const open = (data.deposits as GatewayDepositRecord[]).find((d) =>
        ["Waiting for Payment", "Detected", "Confirming", "Confirmed"].includes(d.status)
      );
      if (open && data.activeInvoiceQrDataUrl) {
        setActiveInvoice({
          requestId: open.id,
          paymentReference: open.payment_reference,
          network: open.network_code,
          currency: open.currency,
          status: open.status,
          depositAddress: open.deposit_address,
          tokenContractAddress: open.token_contract,
          requiredConfirmations: open.required_confirmations,
          confirmations: open.confirmations,
          expectedAmount: open.expected_amount,
          receivedAmount: open.received_amount,
          expiresAt: open.expires_at,
          explorerAddressUrl: open.explorerAddressUrl,
          explorerTxUrl: open.explorerTxUrl,
          txHash: open.tx_hash,
          qrDataUrl: data.activeInvoiceQrDataUrl,
        });
      }
    }
  }, [activeInvoice]);

  const syncActiveInvoice = useCallback(async (requestId: string) => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/deposits/${encodeURIComponent(requestId)}?sync=1`);
      if (!res.ok) return;
      const data = await res.json();
      const r = data.request;
      if (r) {
        setActiveInvoice({
          requestId: r.id,
          paymentReference: r.payment_reference,
          network: r.network_code,
          currency: r.token_symbol,
          status: r.status,
          depositAddress: r.deposit_address,
          tokenContractAddress: r.token_contract,
          requiredConfirmations: r.required_confirmations,
          confirmations: r.confirmations,
          expectedAmount: r.expected_amount,
          receivedAmount: r.received_amount,
          expiresAt: r.expires_at,
          explorerAddressUrl: r.explorerAddressUrl,
          explorerTxUrl: r.explorerTxUrl,
          txHash: r.tx_hash,
          qrDataUrl: data.qrDataUrl,
        });
      }
      await loadOverview(true);
    } finally {
      setSyncing(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    let active = true;
    fetch("/api/deposits").then(async (res) => {
      if (!active || !res.ok) return;
      const data = await res.json();
      setNetworks(data.networks);
      setDeposits(data.deposits);
      const open = (data.deposits as GatewayDepositRecord[]).find((d) =>
        ["Waiting for Payment", "Detected", "Confirming", "Confirmed"].includes(d.status)
      );
      if (open && data.activeInvoiceQrDataUrl) {
        setActiveInvoice({
          requestId: open.id,
          paymentReference: open.payment_reference,
          network: open.network_code,
          currency: open.currency,
          status: open.status,
          depositAddress: open.deposit_address,
          tokenContractAddress: open.token_contract,
          requiredConfirmations: open.required_confirmations,
          confirmations: open.confirmations,
          expectedAmount: open.expected_amount,
          receivedAmount: open.received_amount,
          expiresAt: open.expires_at,
          explorerAddressUrl: open.explorerAddressUrl,
          explorerTxUrl: open.explorerTxUrl,
          txHash: open.tx_hash,
          qrDataUrl: data.activeInvoiceQrDataUrl,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Automatic status polling for active in-flight payment invoices
  useEffect(() => {
    if (
      !activeInvoice ||
      !["Waiting for Payment", "Detected", "Confirming", "Confirmed"].includes(activeInvoice.status)
    ) {
      return;
    }
    const timer = setInterval(() => {
      void syncActiveInvoice(activeInvoice.requestId);
    }, 15000);
    return () => clearInterval(timer);
  }, [activeInvoice, syncActiveInvoice]);

  async function handleGenerateAddress(e: React.FormEvent) {
    e.preventDefault();
    const trimmedAmt = expectedAmount.trim();
    const parsedAmt = Number(trimmedAmt);
    const minAmt = currentNetCfg ? Number(currentNetCfg.minDeposit) : 10;
    const maxAmt = currentNetCfg ? Number(currentNetCfg.maxDeposit) : 1_000_000;
    if (!trimmedAmt || !Number.isFinite(parsedAmt) || parsedAmt < minAmt) {
      setError(`Please enter a deposit amount of at least ${formatUsdt(String(minAmt))} USDT.`);
      return;
    }
    if (parsedAmt > maxAmt) {
      setError(`Maximum single deposit is ${formatUsdt(String(maxAmt))} USDT.`);
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network, expectedAmount: trimmedAmt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to generate deposit address.");
        return;
      }
      setActiveInvoice({
        requestId: data.requestId,
        paymentReference: data.paymentReference,
        network: data.network,
        currency: data.currency,
        status: data.status,
        depositAddress: data.depositAddress,
        addressSource: data.addressSource,
        derivationPath: data.derivationPath,
        isUniquePerUser: data.isUniquePerUser,
        tokenContractAddress: data.tokenContractAddress,
        requiredConfirmations: data.requiredConfirmations,
        confirmations: 0,
        expectedAmount: data.expectedAmount,
        expiresAt: data.expiresAt,
        explorerAddressUrl: data.explorerAddressUrl,
        qrDataUrl: data.qrDataUrl,
      });
      setNotice(
        `Payment invoice ${data.paymentReference} generated. Send USDT exclusively via ${network}.`
      );
      await loadOverview(true);
    } catch {
      setError("Network error while generating deposit address.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyTxHash(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInvoice) {
      setError("Generate or select a payment invoice first.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/deposits/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositId: activeInvoice.requestId,
          txHash: txHashInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "On-chain verification failed.");
      } else {
        setNotice(
          `Blockchain node response: ${data.status}${
            data.confirmations !== undefined ? ` (${data.confirmations} confirmations)` : ""
          }`
        );
        setTxHashInput("");
        await syncActiveInvoice(activeInvoice.requestId);
      }
    } catch {
      setError("Unable to reach verification service.");
    } finally {
      setLoading(false);
    }
  }

  function copyValue(value: string, field: "address" | "reference") {
    void navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  }

  const currentNetCfg = networks?.[network];
  const minDepositNum = currentNetCfg ? Number(currentNetCfg.minDeposit) : 10;
  const maxDepositNum = currentNetCfg ? Number(currentNetCfg.maxDeposit) : 1_000_000;
  const parsedExpectedAmount = Number(expectedAmount.trim());
  const isValidDepositAmount =
    expectedAmount.trim().length > 0 &&
    /^\d+(\.\d+)?$/.test(expectedAmount.trim()) &&
    Number.isFinite(parsedExpectedAmount) &&
    parsedExpectedAmount >= minDepositNum &&
    parsedExpectedAmount <= maxDepositNum;
  const confPct =
    activeInvoice && activeInvoice.requiredConfirmations > 0
      ? Math.min(
          100,
          Math.round(
            ((activeInvoice.confirmations ?? 0) / activeInvoice.requiredConfirmations) * 100
          )
        )
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Deposit USDT
          </h1>
          <p className="text-sm text-muted">
            Choose BEP20 or TRC20, scan the QR code or copy the wallet address, and your balance updates automatically once confirmed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              activeInvoice ? void syncActiveInvoice(activeInvoice.requestId) : void loadOverview(false)
            }
            disabled={syncing}
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing Chain..." : "Refresh Status"}
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <Link href="/dashboard/deposit-history">
              <History className="h-4 w-4" /> Deposit History
            </Link>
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

      <Bep20AutoDepositPanel onDepositPaid={() => void loadOverview(false)} />

      {currentNetCfg && !currentNetCfg.depositAddressConfigured && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> {network} Custody Infrastructure Pending Configuration
          </AlertTitle>
          <AlertDescription>
            Configure an HD extended public key (<code className="rounded bg-subtle px-1 font-mono-tabular">HD_XPUB_{network}</code>), custody address pool, or treasury address in Super Admin → Network Management before generating live addresses.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Step 1: Payment Request Setup */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              1. Configure USDT Deposit
            </CardTitle>
            <CardDescription>
              Choose your blockchain network and enter your deposit amount to generate a verified custody invoice.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleGenerateAddress} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Cryptocurrency Asset</Label>
                <div className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/60 px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-heading">USDT — Tether USD</p>
                    <p className="text-[11px] text-muted">Institutional multi-chain custody settlement</p>
                  </div>
                  <Badge variant="verified">Active</Badge>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Select Blockchain Network</Label>
                <div className="grid grid-cols-2 gap-3">
                  {(["BEP20", "TRC20"] as const).map((code) => {
                    const cfg = networks?.[code];
                    const selected = network === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setNetwork(code)}
                        className={`rounded-xl border p-3 text-left transition-all ${
                          selected
                            ? "border-blue-600 bg-blue-600/8 ring-2 ring-blue-600/20 dark:border-blue-400 dark:bg-blue-500/15"
                            : "border-hairline bg-subtle/40 hover:bg-subtle"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-sm font-bold text-heading">
                            {code}
                          </span>
                          {cfg?.isTestnet && <Badge variant="warning">Testnet</Badge>}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {code === "BEP20" ? "BNB Smart Chain" : "TRON Network"}
                        </p>
                        <p className="mt-2 font-mono-tabular text-[11px] text-body">
                          {cfg ? `${cfg.requiredConfirmations} confs` : "—"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="expectedAmount">Deposit Amount (USDT) *</Label>
                <Input
                  id="expectedAmount"
                  type="number"
                  step="any"
                  min={minDepositNum}
                  max={maxDepositNum}
                  required
                  value={expectedAmount}
                  onChange={(e) => setExpectedAmount(e.target.value)}
                  placeholder={currentNetCfg ? `Enter amount (Min ${formatUsdt(currentNetCfg.minDeposit)} USDT)` : "100.00"}
                />
                {currentNetCfg && (
                  <p className="text-[11px] text-muted">
                    Required · Limits: {formatUsdt(currentNetCfg.minDeposit)} –{" "}
                    {formatUsdt(currentNetCfg.maxDeposit)} USDT per transfer
                  </p>
                )}
              </div>

              {currentNetCfg && (
                <div className="rounded-xl border border-hairline bg-subtle/50 p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted">Token Contract</span>
                    <span className="font-mono-tabular text-heading">
                      {truncateMiddle(currentNetCfg.contractAddress, 10, 8)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Token Precision</span>
                    <span className="font-mono-tabular text-body">
                      {currentNetCfg.decimals} decimals
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Required Finality</span>
                    <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                      {currentNetCfg.requiredConfirmations} confirmations
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Node Health</span>
                    <StatusBadge status={currentNetCfg.healthStatus} />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={
                  loading ||
                  !isValidDepositAmount ||
                  !currentNetCfg?.depositAddressConfigured ||
                  !currentNetCfg?.enabled
                }
              >
                {loading
                  ? "Allocating Address..."
                  : !isValidDepositAmount
                  ? `Enter Deposit Amount (Min ${formatUsdt(String(minDepositNum))} USDT)`
                  : "Generate Deposit Address"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Step 2: Live Deposit Invoice, QR Code & On-Chain Status */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>2. Payment Details &amp; Live Confirmation Tracker</CardTitle>
                <CardDescription>
                  Transfer USDT to your assigned address below. Our background listener detects and credits confirmed transfers automatically.
                </CardDescription>
              </div>
              {activeInvoice && <StatusBadge status={activeInvoice.status} />}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {!activeInvoice ? (
              <div className="rounded-xl border border-dashed border-hairline bg-subtle/30 p-8 text-center">
                <QrCode className="mx-auto h-10 w-10 text-muted" />
                <p className="mt-3 text-sm font-semibold text-heading">
                  No Active Deposit Invoice Selected
                </p>
                <p className="mt-1 text-xs text-muted">
                  Select BEP20 or TRC20 on the left and click <strong>Generate Deposit Address</strong> to display your scannable QR code and payment reference.
                </p>
              </div>
            ) : (
              <>
                <Alert variant="warning">
                  <AlertTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    <AlertTriangle className="h-4 w-4" /> Critical Network Warning
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Send <strong>ONLY USDT</strong> via{" "}
                    <strong>
                      {activeInvoice.network === "BEP20"
                        ? "BEP20 (BNB Smart Chain)"
                        : "TRC20 (TRON Network)"}
                    </strong>{" "}
                    to this address (contract{" "}
                    <code className="font-mono-tabular">
                      {truncateMiddle(activeInvoice.tokenContractAddress, 8, 6)}
                    </code>
                    ). Cross-chain transfers or unsupported tokens may not be recoverable.
                  </AlertDescription>
                </Alert>

                <div className="grid gap-5 sm:grid-cols-[200px_1fr]">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-hairline bg-white p-3 shadow-sm">
                    <Image
                      src={activeInvoice.qrDataUrl}
                      alt={`USDT ${activeInvoice.network} Deposit QR Code`}
                      width={176}
                      height={176}
                      unoptimized
                      className="rounded-lg"
                    />
                    <span className="mt-2 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                      USDT · {activeInvoice.network}
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl border border-hairline bg-subtle/50 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium uppercase tracking-wider text-muted">
                          Deposit Wallet Address
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          onClick={() => copyValue(activeInvoice.depositAddress, "address")}
                        >
                          {copiedField === "address" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedField === "address" ? "Copied Address" : "Copy Address"}
                        </Button>
                      </div>
                      <p className="font-mono-tabular break-all text-sm font-semibold text-heading">
                        {activeInvoice.depositAddress}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-muted">
                        <span>
                          Custody:{" "}
                          {activeInvoice.isUniquePerUser
                            ? "Dedicated User Address"
                            : "Verified Treasury Address"}
                        </span>
                        {activeInvoice.explorerAddressUrl && (
                          <a
                            href={activeInvoice.explorerAddressUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                          >
                            View Address <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                        <div className="flex items-center justify-between">
                          <span className="uppercase tracking-wider text-muted">
                            Payment Reference
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            type="button"
                            className="h-6 px-2"
                            onClick={() => copyValue(activeInvoice.paymentReference, "reference")}
                          >
                            {copiedField === "reference" ? (
                              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            Copy Ref
                          </Button>
                        </div>
                        <p className="mt-1 font-mono-tabular text-xs font-semibold text-heading">
                          {activeInvoice.paymentReference}
                        </p>
                      </div>

                      <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
                        <span className="uppercase tracking-wider text-muted">
                          Expected Amount
                        </span>
                        <p className="mt-1 font-mono-tabular text-sm font-bold text-heading">
                          {activeInvoice.expectedAmount
                            ? `${formatUsdt(activeInvoice.expectedAmount)} USDT`
                            : "Open Amount"}
                        </p>
                        <p className="text-[11px] text-muted">
                          Expires {formatUtcDate(activeInvoice.expiresAt)}
                        </p>
                      </div>
                    </div>

                    {/* Confirmation Progress Bar */}
                    <div className="rounded-xl border border-hairline bg-subtle/40 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-heading">
                          Blockchain Confirmations
                        </span>
                        <span className="font-mono-tabular font-semibold text-heading">
                          {activeInvoice.confirmations ?? 0} /{" "}
                          {activeInvoice.requiredConfirmations} blocks
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-hairline">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                          style={{ width: `${confPct}%` }}
                        />
                      </div>
                      {activeInvoice.txHash && (
                        <div className="flex items-center justify-between pt-1 text-[11px]">
                          <span className="font-mono-tabular text-muted">
                            Tx: {truncateMiddle(activeInvoice.txHash, 10, 10)}
                          </span>
                          {activeInvoice.explorerTxUrl && (
                            <a
                              href={activeInvoice.explorerTxUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                            >
                              Explorer <ArrowUpRight className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Independent Tx Hash Acceleration / Manual Check */}
                <form
                  onSubmit={handleVerifyTxHash}
                  className="rounded-xl border border-hairline bg-subtle/40 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-semibold text-heading">
                      Optional: Trigger Immediate On-Chain Verification by Transaction Hash
                    </span>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={txHashInput}
                      onChange={(e) => setTxHashInput(e.target.value)}
                      placeholder={
                        activeInvoice.network === "BEP20"
                          ? "Paste 0x... BSC transaction hash"
                          : "Paste 64-character TRON transaction ID"
                      }
                      required
                    />
                    <Button type="submit" variant="secondary" disabled={loading}>
                      {loading ? "Inspecting RPC..." : "Verify Tx On-Chain"}
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted">
                    Amounts and confirmation counts are read exclusively from the blockchain node — never from client input.
                  </p>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Deposits Summary Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Payment Gateway Deposits</CardTitle>
            <CardDescription>
              Select an active invoice to view its QR code, or open full Deposit History for audit trails.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/deposit-history">View All History</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted">No gateway deposit requests yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Network</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead>Verified</TableHead>
                  <TableHead>Confirmations</TableHead>
                  <TableHead>Tx Hash</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deposits.slice(0, 10).map((dep) => (
                  <TableRow key={dep.id}>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                      {dep.payment_reference}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-heading">
                      {dep.network_code}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {dep.expected_amount ? `${formatUsdt(dep.expected_amount)} USDT` : "Open"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {dep.received_amount ? `${formatUsdt(dep.received_amount)} USDT` : "—"}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {dep.confirmations}/{dep.required_confirmations}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {dep.tx_hash && dep.explorerTxUrl ? (
                        <a
                          href={dep.explorerTxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {truncateMiddle(dep.tx_hash, 6, 6)}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted">Awaiting tx</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={dep.status} />
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void syncActiveInvoice(dep.id)}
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
    </div>
  );
}
