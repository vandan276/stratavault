"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TimerOff,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatUsdt } from "@/lib/math/decimal";

interface Bep20Session {
  id: string;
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
  expiresAt: string;
  remainingSeconds: number;
  paidAt: string | null;
  usdtContract: string;
  qrDataUrl?: string;
  explorerAddressUrl: string;
  explorerTxUrl: string | null;
  sweepStatus?: "PENDING" | "GAS_FUNDED" | "SWEPT_TO_MASTER" | "FAILED" | null;
  sweepTxHash?: string | null;
  sweepExplorerUrl?: string | null;
}

interface GatewayStatus {
  migrationPending?: boolean;
  hdConfigured: boolean;
  autoSweepConfigured: boolean;
  requiredConfirmations: number;
  sessionDurationMinutes: number;
  usdtContract: string;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function Bep20AutoDepositPanel({
  onDepositPaid,
}: {
  onDepositPaid?: () => void;
}) {
  const [expectedAmount, setExpectedAmount] = useState("10");
  const [session, setSession] = useState<Bep20Session | null>(null);
  const [gateway, setGateway] = useState<GatewayStatus | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [nextPollIn, setNextPollIn] = useState(10);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollInFlightRef = useRef(false);
  const onPaidRef = useRef(onDepositPaid);

  useEffect(() => {
    onPaidRef.current = onDepositPaid;
  }, [onDepositPaid]);

  const syncRemaining = useCallback((sess: Bep20Session | null) => {
    if (!sess || sess.status !== "AWAITING_PAYMENT") {
      setSecondsLeft(0);
      return;
    }
    const diff = Math.max(
      0,
      Math.floor((new Date(sess.expiresAt).getTime() - Date.now()) / 1000)
    );
    setSecondsLeft(diff);
  }, []);

  // Load existing active session (if any) on mount
  useEffect(() => {
    let mounted = true;
    fetch("/api/v1/deposit/generate-session")
      .then(async (res) => {
        if (!mounted || !res.ok) return;
        const data = await res.json();
        setGateway(data.gateway ?? null);
        if (data.activeSession) {
          setSession(data.activeSession);
          syncRemaining(data.activeSession);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [syncRemaining]);

  const activeSessionId = session?.id ?? null;
  const activeSessionStatus = session?.status ?? null;

  const pollSessionOnce = useCallback(
    async (sessionId: string, showSpinner = false) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      if (showSpinner) setChecking(true);
      try {
        const res = await fetch(
          `/api/v1/deposit/session/${encodeURIComponent(sessionId)}?scan=1`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { session?: Bep20Session };
        if (!data.session) return;
        setSession((prev) => ({
          ...data.session!,
          qrDataUrl: data.session!.qrDataUrl || prev?.qrDataUrl,
        }));
        syncRemaining(data.session);
        if (data.session.status === "PAID") {
          onPaidRef.current?.();
        }
      } catch {
        // Retry automatically on next 10s tick
      } finally {
        pollInFlightRef.current = false;
        setNextPollIn(10);
        if (showSpinner) setChecking(false);
      }
    },
    [syncRemaining]
  );

  // 1-second precision reverse countdown timer + 10-second live BSC scan countdown
  useEffect(() => {
    if (!session || (session.status !== "AWAITING_PAYMENT" && session.status !== "DETECTED")) {
      return;
    }

    const timer = setInterval(() => {
      setNextPollIn((prev) => (prev <= 1 ? 10 : prev - 1));

      if (session.status === "AWAITING_PAYMENT") {
        const diff = Math.max(
          0,
          Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)
        );
        setSecondsLeft(diff);
        if (diff <= 0) {
          // Run one final on-chain BSC check right at 00:00 before marking expired
          void pollSessionOnce(session.id, false);
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [session, pollSessionOnce]);

  // Guaranteed every-10-seconds BSC live scan while session is active or confirming
  // (never drops after 45s like serverless SSE; also checks immediately on tab focus)
  useEffect(() => {
    if (
      !activeSessionId ||
      (activeSessionStatus !== "AWAITING_PAYMENT" && activeSessionStatus !== "DETECTED")
    ) {
      return;
    }

    // Immediate first check on session open/resume, then strictly every 10 seconds
    const initialTimer = setTimeout(() => {
      void pollSessionOnce(activeSessionId, false);
    }, 1500);

    const pollInterval = setInterval(() => {
      void pollSessionOnce(activeSessionId, false);
    }, 10_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void pollSessionOnce(activeSessionId, false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeSessionId, activeSessionStatus, pollSessionOnce]);

  async function handleGenerateSession() {
    setError(null);
    setGenerating(true);
    try {
      const trimmed = expectedAmount.trim();
      const res = await fetch("/api/v1/deposit/generate-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedAmount: trimmed ? trimmed : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to generate BEP-20 deposit address.");
        return;
      }
      setSession(data.session);
      syncRemaining(data.session);
    } catch {
      setError("Network error while creating BEP-20 deposit session.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleManualScan() {
    if (!session) return;
    setError(null);
    await pollSessionOnce(session.id, true);
  }

  async function copyAddress() {
    if (!session || session.status === "EXPIRED") return;
    await navigator.clipboard.writeText(session.depositAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const totalSec = (gateway?.sessionDurationMinutes || 10) * 60;
  const timerPct =
    session?.status === "AWAITING_PAYMENT"
      ? Math.min(100, Math.max(0, Math.round((secondsLeft / totalSec) * 100)))
      : 0;
  const isUrgent = secondsLeft > 0 && secondsLeft <= 120;

  return (
    <Card className="overflow-hidden border border-hairline bg-surface">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
      <CardHeader className="border-b border-hairline pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              <CardTitle>Instant USDT (BEP-20) Auto-Deposit</CardTitle>
              <Badge variant="default">
                10-Min Unique HD Address
              </Badge>
            </div>
            <CardDescription className="mt-1">
              Derives a dedicated one-time BSC Mainnet (Chain 56) address with 15-block automatic
              Main E-Wallet crediting &amp; instant master-wallet sweep.
            </CardDescription>
          </div>

          {session && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleManualScan()}
              disabled={checking || session.status === "PAID"}
            >
              <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Scanning BSC..." : "Check BSC Now"}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {gateway?.migrationPending && (
          <Alert variant="warning">
            <AlertTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Database Migration Pending
            </AlertTitle>
            <AlertDescription>
              Run <code className="rounded bg-subtle px-1 font-mono-tabular">supabase/migrations/0012_bep20_auto_deposit_sweep.sql</code> in the Supabase SQL Editor to create the{" "}
              <code className="rounded bg-subtle px-1 font-mono-tabular">deposit_sessions</code>,{" "}
              <code className="rounded bg-subtle px-1 font-mono-tabular">sweep_records</code>, and{" "}
              <code className="rounded bg-subtle px-1 font-mono-tabular">wallet_ledger</code> tables.
            </AlertDescription>
          </Alert>
        )}

        {gateway && !gateway.hdConfigured && (
          <Alert variant="warning">
            <AlertTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> HD Wallet Mnemonic Required
            </AlertTitle>
            <AlertDescription>
              Configure <code className="rounded bg-subtle px-1 font-mono-tabular">HD_WALLET_MNEMONIC</code>,{" "}
              <code className="rounded bg-subtle px-1 font-mono-tabular">MASTER_SWEEP_WALLET_ADDRESS</code>, and{" "}
              <code className="rounded bg-subtle px-1 font-mono-tabular">HOT_GAS_WALLET_PRIVATE_KEY</code> in your
              Vercel Production environment variables to activate unique 10-minute BIP-44 address generation &amp; instant sweeping.
            </AlertDescription>
          </Alert>
        )}

        {/* Initial Trigger State OR Expired State */}
        {(!session || session.status === "EXPIRED") && (
          <div className="space-y-4">
            {session?.status === "EXPIRED" && (
              <Alert variant="destructive">
                <AlertTitle className="flex items-center gap-2">
                  <TimerOff className="h-4 w-4" /> Session Expired — Address Disabled
                </AlertTitle>
                <AlertDescription>
                  The 10-minute deposit window elapsed with 0 USDT detected. For your safety, the
                  previous address has been disabled. Generate a fresh BEP-20 address below before sending funds.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="bep20-auto-amount">
                  Expected Deposit Amount (USDT, optional)
                </Label>
                <Input
                  id="bep20-auto-amount"
                  type="number"
                  min="10"
                  step="any"
                  value={expectedAmount}
                  onChange={(e) => setExpectedAmount(e.target.value)}
                  placeholder="e.g. 10.00"
                />
              </div>
              <Button
                size="lg"
                onClick={() => void handleGenerateSession()}
                disabled={
                  generating || Boolean(gateway?.migrationPending) || (gateway !== null && !gateway.hdConfigured)
                }
                className="font-bold"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating Address...
                  </>
                ) : session?.status === "EXPIRED" ? (
                  <>
                    <QrCode className="h-4 w-4" /> Generate New Address
                  </>
                ) : (
                  <>
                    <QrCode className="h-4 w-4" /> Deposit / Generate Address
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Active / Detected / Paid Session View */}
        {session && session.status !== "EXPIRED" && (
          <div className="space-y-5">
            {/* Status & 10:00 Reverse Countdown Bar */}
            <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Real-Time Deposit Status
                </div>

                {session.status === "AWAITING_PAYMENT" && (
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-sm font-bold text-amber-600 dark:text-amber-300">
                      <Clock className="h-4 w-4 animate-pulse" />
                      Awaiting Payment
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                      {checking
                        ? "Scanning BSC Mainnet now..."
                        : `Auto-scanning BSC every 10s · Next check in ${nextPollIn}s`}
                    </div>
                  </div>
                )}

                {session.status === "DETECTED" && (
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/30 bg-[#e6f8b5] px-3 py-1 text-sm font-semibold text-[#0d3116] dark:border-[#b8f22c]/35 dark:bg-[#b8f22c]/15 dark:text-[#ccf852]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Payment Detected — Confirming on BSC ({session.confirmations}/
                      {session.requiredConfirmations} blocks)...
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                      Auto-checking confirmations every 10s · Credits &amp; settles to Master Wallet automatically
                    </div>
                  </div>
                )}

                {session.status === "PAID" && (
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Deposit Successful! Credited to Main E-Wallet
                    </div>
                    {session.sweepStatus === "SWEPT_TO_MASTER" && (
                      <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        Confirmed on BSC &amp; settled to Master Treasury
                        {session.sweepExplorerUrl && (
                          <>
                            {" · "}
                            <a
                              href={session.sweepExplorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="underline"
                            >
                              View Settlement TX
                            </a>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {session.status === "AWAITING_PAYMENT" && (
                <div className="min-w-[190px] rounded-xl border border-hairline bg-surface px-4 py-2.5 text-center">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-muted">
                    Expires In
                  </div>
                  <div
                    className={`font-mono-tabular text-3xl font-black tracking-tight ${
                      isUrgent
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-[#166534] dark:text-[#b8f22c]"
                    }`}
                  >
                    {formatCountdown(secondsLeft)}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                    <div
                      className={`h-full transition-all duration-1000 ${
                        isUrgent ? "bg-rose-500" : "bg-[#166534] dark:bg-[#b8f22c]"
                      }`}
                      style={{ width: `${timerPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Network Warning Banner */}
            <Alert variant="warning">
              <AlertTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4" /> Network Notice
              </AlertTitle>
              <AlertDescription className="text-xs">
                <strong>
                  Send only USDT via BNB Smart Chain (BEP-20). Address valid for 10 minutes.
                </strong>{" "}
                Contract:{" "}
                <code className="font-mono-tabular">{session.usdtContract}</code> (18 decimals).
              </AlertDescription>
            </Alert>

            {/* Address + Scannable QR Code */}
            {session.status !== "PAID" ? (
              <div className="grid gap-6 md:grid-cols-[210px_1fr] md:items-center">
                <div className="flex flex-col items-center justify-center rounded-2xl border border-hairline bg-white p-3.5 shadow-sm">
                  {session.qrDataUrl ? (
                    <Image
                      src={session.qrDataUrl}
                      alt="BEP-20 USDT Deposit QR Code"
                      width={184}
                      height={184}
                      unoptimized
                      className="rounded-lg"
                    />
                  ) : (
                    <div className="flex h-[184px] w-[184px] items-center justify-center text-xs text-slate-500">
                      Loading QR...
                    </div>
                  )}
                  <span className="mt-2 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    USDT • BEP-20 (BSC)
                  </span>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-hairline bg-subtle/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted">
                        Unique BEP-20 Deposit Address
                      </span>
                      <Button size="sm" variant="secondary" onClick={() => void copyAddress()}>
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy Address
                          </>
                        )}
                      </Button>
                    </div>
                    <p className="mt-2 break-all font-mono-tabular text-sm font-bold text-heading">
                      {session.depositAddress}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
                      <span>Path: {session.derivationPath}</span>
                      <span>•</span>
                      <span>Confirmations: {session.requiredConfirmations} BSC blocks (~45s)</span>
                      <a
                        href={session.explorerAddressUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        View on BscScan <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>

                  {session.status === "DETECTED" && session.txHash && (
                    <div className="rounded-xl border border-[#166534]/25 bg-[#edf7d6]/60 dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/10 p-3.5 text-xs">
                      <div className="font-bold text-[#166534] dark:text-[#b8f22c]">
                        Detected {formatUsdt(session.amountDetected)} USDT on BSC
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-muted">
                        <span className="font-mono-tabular">
                          TX: {session.txHash.slice(0, 14)}...{session.txHash.slice(-10)}
                        </span>
                        {session.explorerTxUrl && (
                          <a
                            href={session.explorerTxUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                          >
                            BscScan <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-5 w-5" />
                    <span className="text-lg font-bold">
                      +{formatUsdt(session.amountDetected)} USDT Credited to Main E-Wallet
                    </span>
                  </div>
                  <Button size="sm" onClick={() => setSession(null)}>
                    New Deposit
                  </Button>
                </div>
                {session.txHash && session.explorerTxUrl && (
                  <p className="text-xs text-muted">
                    Confirmed TX:{" "}
                    <a
                      href={session.explorerTxUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                    >
                      {session.txHash} <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
