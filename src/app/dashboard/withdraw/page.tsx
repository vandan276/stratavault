"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  ShieldX,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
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
import {
  allowedWithdrawalOptions,
  isAllowedWithdrawalAmount,
} from "@/lib/withdrawals/rules";

interface PayoutTelemetry {
  id: string;
  withdrawalId: string;
  destinationAddress: string;
  amountUsdt: string;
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
  blockNumber: number | null;
  confirmations: number;
  requiredConfirmations: number;
  status:
    | "PENDING"
    | "MASTER_SENT"
    | "RELAY_GAS_FUNDED"
    | "USER_BROADCASTED"
    | "CONFIRMING"
    | "COMPLETED"
    | "FAILED";
  withdrawalStatus: string;
  errorLog: string | null;
  lastCheckedAt: string | null;
  bscscanVerifiedAt: string | null;
  completedAt: string | null;
}

interface WithdrawalRecord {
  id: string;
  network: "BEP20" | "TRC20";
  amount: string;
  fee_amount: string;
  net_amount: string;
  destination_address: string;
  destinationExplorerUrl?: string;
  status: string;
  rejection_reason: string | null;
  tx_hash: string | null;
  explorerTxUrl?: string | null;
  created_at: string;
  payout?: PayoutTelemetry | null;
}

interface BeneficiaryRecord {
  id: string;
  network: "BEP20" | "TRC20";
  address: string;
  label: string | null;
  cooling_off_until: string | null;
  bscscan_verified?: boolean;
  bscscan_verified_at?: string | null;
  bscscan_verification_tier?: string | null;
  explorerUrl?: string;
}

interface WalletBalances {
  roiBalance: string;
  referralBalance: string;
  totalWithdrawable: string;
  availableBalance: string;
  investedBalance: string;
  restrictedBalance: string;
}

interface GatewayInfo {
  migrationPending?: boolean;
  autoWithdrawalEnabled: boolean;
  masterSignerConfigured: boolean;
  hdConfigured: boolean;
  pollIntervalSeconds: number;
  requiredConfirmations: number;
}

interface AddressVerification {
  valid: boolean;
  normalizedAddress: string | null;
  tier: string;
  usdtBalance: string;
  bnbBalance: string;
  txCount: number;
  hasUsdtHistory: boolean;
  bscScanUrl: string | null;
  code: string;
  reason: string;
}

interface OtpChallenge {
  otpId: string;
  maskedEmail: string;
  expiresAt: string;
  devOtpCode?: string;
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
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
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);
  const [limits, setLimits] = useState<Record<string, unknown>>({});
  const [gateway, setGateway] = useState<GatewayInfo | null>(null);

  // Withdraw form state
  const [sourceWallet, setSourceWallet] = useState<"roi" | "referral">("roi");
  const [amount, setAmount] = useState("");
  const [addressMode, setAddressMode] = useState<"saved" | "new">("saved");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [beneficiaryLabel, setBeneficiaryLabel] = useState("");

  // Live BscScan address verification state
  const [verifyingAddress, setVerifyingAddress] = useState(false);
  const [addressCheck, setAddressCheck] = useState<AddressVerification | null>(null);

  // Email OTP state
  const [otpChallenge, setOtpChallenge] = useState<OtpChallenge | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Right-column Save Beneficiary form state
  const [newBenAddr, setNewBenAddr] = useState("");
  const [newBenLabel, setNewBenLabel] = useState("");
  const [savingBeneficiary, setSavingBeneficiary] = useState(false);

  // Active 2-Hop Live BscScan Tracker (polls every 10 seconds!)
  const [trackedPayout, setTrackedPayout] = useState<PayoutTelemetry | null>(null);
  const [pollingBsc, setPollingBsc] = useState(false);
  const [nextPollIn, setNextPollIn] = useState(10);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyWithdrawalsPayload = useCallback((data: Record<string, unknown>) => {
    if (data.balances) setBalances(data.balances as WalletBalances);
    const wdList = (data.withdrawals ?? []) as WithdrawalRecord[];
    const benList = (data.allowlistedAddresses ?? []) as BeneficiaryRecord[];
    setWithdrawals(wdList);
    setBeneficiaries(benList);
    setLimits((data.limits ?? {}) as Record<string, unknown>);
    if (data.gateway) setGateway(data.gateway as GatewayInfo);

    if (benList.length === 0) {
      setAddressMode("new");
    }

    // Automatically attach live 10s tracker to any active in-flight 2-hop withdrawal
    const inFlight = wdList.find(
      (w) =>
        w.payout &&
        w.status !== "Completed" &&
        w.status !== "Rejected" &&
        w.payout.status !== "COMPLETED"
    );
    if (inFlight?.payout) {
      setTrackedPayout((prev) =>
        prev && prev.withdrawalId === inFlight.payout!.withdrawalId
          ? inFlight.payout!
          : prev ?? inFlight.payout!
      );
    }
  }, []);

  const load = useCallback(async () => {
    const res = await fetch("/api/withdrawals", { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error || "Unable to load withdrawal wallet balances. Please refresh.");
      return;
    }
    if (data) applyWithdrawalsPayload(data);
  }, [applyWithdrawalsPayload]);

  useEffect(() => {
    let active = true;
    fetch("/api/withdrawals", { cache: "no-store" }).then(async (res) => {
      const data = await res.json().catch(() => null);
      if (!active) return;
      if (!res.ok) {
        setError(data?.error || "Unable to load withdrawal wallet balances. Please refresh.");
        return;
      }
      if (data) applyWithdrawalsPayload(data);
    });
    return () => {
      active = false;
    };
  }, [applyWithdrawalsPayload]);

  // OTP 1-second expiry countdown
  useEffect(() => {
    if (!otpChallenge) return;
    const id = setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((new Date(otpChallenge.expiresAt).getTime() - Date.now()) / 1000)
      );
      setOtpSecondsLeft(diff);
    }, 1000);
    return () => clearInterval(id);
  }, [otpChallenge]);

  // Live 10-second BscScan verification poller for active 2-hop withdrawal
  const pollWithdrawalStatus = useCallback(
    async (withdrawalId: string) => {
      setPollingBsc(true);
      try {
        const res = await fetch(`/api/withdrawals/${encodeURIComponent(withdrawalId)}/status`);
        if (res.ok) {
          const data = await res.json();
          if (data.payout) {
            setTrackedPayout(data.payout as PayoutTelemetry);
          }
          if (data.balances) {
            setBalances(data.balances as WalletBalances);
          }
          if (data.payout?.status === "COMPLETED") {
            setNotice(
              `Withdrawal of ${formatUsdt(data.payout.amountUsdt)} USDT confirmed on BscScan (${data.payout.confirmations}/${data.payout.requiredConfirmations} blocks)!`
            );
            void load();
          }
        }
      } finally {
        setPollingBsc(false);
        setNextPollIn(10);
      }
    },
    [load]
  );

  const trackedId = trackedPayout?.withdrawalId ?? null;
  const trackedStatus = trackedPayout?.status ?? null;

  useEffect(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    const shouldPoll =
      Boolean(trackedId) &&
      trackedStatus !== "COMPLETED" &&
      trackedStatus !== "FAILED";

    if (!shouldPoll || !trackedId) return;

    const countdown = setInterval(() => {
      setNextPollIn((prev) => (prev <= 1 ? 10 : prev - 1));
    }, 1000);

    pollTimerRef.current = setInterval(() => {
      void pollWithdrawalStatus(trackedId);
    }, 10_000);

    return () => {
      clearInterval(countdown);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [trackedId, trackedStatus, pollWithdrawalStatus]);

  async function verifyAddressOnBscScan(addr: string) {
    const trimmed = addr.trim();
    if (!trimmed) {
      setAddressCheck(null);
      return null;
    }
    setVerifyingAddress(true);
    setError(null);
    try {
      const res = await fetch("/api/withdrawals/verify-address", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: trimmed }),
      });
      const data = await res.json();
      if (res.ok && data.verification) {
        setAddressCheck(data.verification as AddressVerification);
        if (data.verification.valid && data.verification.normalizedAddress) {
          setDestinationAddress(data.verification.normalizedAddress);
        }
        return data.verification as AddressVerification;
      }
      setError(data.error || "Unable to check address on BscScan.");
      return null;
    } catch {
      setError("Network error while checking address on BscScan.");
      return null;
    } finally {
      setVerifyingAddress(false);
    }
  }

  async function handleSaveBeneficiary(e: React.FormEvent) {
    e.preventDefault();
    setSavingBeneficiary(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/withdrawals/beneficiaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: newBenAddr.trim(),
          label: newBenLabel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Address failed BscScan USDT (BEP-20) verification.");
        return;
      }
      setNotice(
        `Beneficiary "${data.beneficiary.label}" (${truncateMiddle(data.beneficiary.address, 8, 6)}) verified on BscScan and saved.`
      );
      setNewBenAddr("");
      setNewBenLabel("");
      setAddressMode("saved");
      setDestinationAddress(data.beneficiary.address);
      setBeneficiaryLabel(data.beneficiary.label);
      setAddressCheck(data.verification ?? null);
      await load();
    } catch {
      setError("Network error while saving beneficiary.");
    } finally {
      setSavingBeneficiary(false);
    }
  }

  async function handleRemoveBeneficiary(id: string) {
    setError(null);
    const res = await fetch(`/api/withdrawals/beneficiaries?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotice("Saved beneficiary removed.");
      await load();
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedAddr = destinationAddress.trim();
    if (!amount || !isAllowedWithdrawalAmount(amount)) {
      setError("Please select a valid withdrawal amount (10, 20, ... 100, 200 ... USDT).");
      return;
    }
    if (!trimmedAddr) {
      setError("Please select a saved beneficiary or enter a USDT (BEP-20) wallet address.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/withdrawals/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceWallet,
          amount,
          destinationAddress: trimmedAddr,
          beneficiaryLabel:
            beneficiaryLabel.trim() ||
            beneficiaries.find((b) => b.address.toLowerCase() === trimmedAddr.toLowerCase())?.label ||
            "USDT BEP-20 Beneficiary",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to send withdrawal OTP.");
        return;
      }

      if (data.verification) {
        setAddressCheck(data.verification as AddressVerification);
      }
      if (data.beneficiary?.address) {
        setDestinationAddress(data.beneficiary.address);
      }
      setOtpChallenge({
        otpId: data.otpId,
        maskedEmail: data.maskedEmail,
        expiresAt: data.expiresAt,
        devOtpCode: data.devOtpCode,
      });
      setOtpSecondsLeft(
        Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000))
      );
      setOtpCode("");
      setNotice(
        `Address verified on BscScan & saved as beneficiary. 6-digit OTP sent to ${data.maskedEmail}.`
      );
      await load();
    } catch {
      setError("Network error while requesting withdrawal OTP.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleConfirmOtpWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    if (!otpChallenge) return;
    setError(null);
    setNotice(null);
    setSubmittingWithdraw(true);

    try {
      const res = await fetch("/api/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          network: "BEP20",
          sourceWallet,
          amount,
          destinationAddress: destinationAddress.trim(),
          beneficiaryLabel: beneficiaryLabel.trim() || undefined,
          otpId: otpChallenge.otpId,
          otpCode: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Withdrawal verification failed.");
        return;
      }

      setOtpChallenge(null);
      setOtpCode("");
      setAmount("");

      if (data.payout) {
        setTrackedPayout(data.payout as PayoutTelemetry);
      }

      setNotice(
        data.payout?.userTxHash
          ? `OTP verified! 2-hop BEP-20 payout broadcasted via unique relay wallet. Checking BscScan every 10 seconds for finality.`
          : `Withdrawal request confirmed! Your ${formatUsdt(data.netAmount ?? amount)} USDT (BEP-20) will be credited to your wallet within 10–15 minutes.`
      );
      await load();
    } catch {
      setError("Network error while executing withdrawal.");
    } finally {
      setSubmittingWithdraw(false);
    }
  }

  const selectedWalletBalance =
    sourceWallet === "roi" ? balances.roiBalance : balances.referralBalance;
  const selectedWalletBalanceNum = Number(selectedWalletBalance) || 0;
  const selectedWalletLabel =
    sourceWallet === "roi" ? "ROI Wallet (Trading Profits)" : "Referral Wallet (Team Rewards)";

  const payoutStepIndex = (() => {
    if (!trackedPayout) return 0;
    if (trackedPayout.status === "COMPLETED") return 4;
    if (trackedPayout.status === "CONFIRMING" || trackedPayout.status === "USER_BROADCASTED") return 3;
    if (trackedPayout.status === "MASTER_SENT" || trackedPayout.status === "RELAY_GAS_FUNDED") return 2;
    return 1;
  })();

  const confirmPct = trackedPayout
    ? Math.min(
        100,
        Math.round(
          (trackedPayout.confirmations / Math.max(1, trackedPayout.requiredConfirmations)) * 100
        )
      )
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Withdraw USDT (BEP-20)
          </h1>
          <p className="text-sm text-muted">
            BscScan-verified beneficiaries, email OTP security, 10–15 min USDT (BEP-20) settlement
            via unique relay wallet, and live 10-second BscScan tracking.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {gateway?.migrationPending && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Database Migration Required
          </AlertTitle>
          <AlertDescription>
            Run{" "}
            <code className="rounded bg-subtle px-1 font-mono-tabular">
              supabase/migrations/0015_bep20_auto_withdrawal_and_otp.sql
            </code>{" "}
            in the Supabase SQL Editor to activate automated 2-hop BEP-20 withdrawals, BscScan
            beneficiary verification, and Email OTP.
          </AlertDescription>
        </Alert>
      )}

      {/* Live USDT Wallet Balances by Account */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setSourceWallet("roi");
            setAmount("");
            setOtpChallenge(null);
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
            setOtpChallenge(null);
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
            Reserved pending payout: {formatUsdt(balances.restrictedBalance)} USDT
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

      {/* ============ LIVE 2-HOP WITHDRAWAL TRACKER (POLLS BSCSCAN EVERY 10s) ============ */}
      {trackedPayout && (() => {
        const isAwaitingDispatch =
          trackedPayout.withdrawalStatus === "Pending" ||
          trackedPayout.withdrawalStatus === "Under Review";
        return (
        <Card className="overflow-hidden border border-hairline bg-surface">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader className="border-b border-hairline pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {trackedPayout.status === "COMPLETED" ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  ) : trackedPayout.status === "FAILED" ? (
                    <AlertTriangle className="h-5 w-5 text-red-500" />
                  ) : (
                    <Loader2 className="h-5 w-5 animate-spin text-[#166534] dark:text-[#b8f22c]" />
                  )}
                  <CardTitle>
                    Live BEP-20 Withdrawal Tracker · {formatUsdt(trackedPayout.amountUsdt)}{" "}
                    USDT
                  </CardTitle>
                  {isAwaitingDispatch ? (
                    <Badge variant="warning">Processing · 10–15 mins</Badge>
                  ) : (
                    <StatusBadge status={trackedPayout.status} />
                  )}
                </div>
                <CardDescription className="mt-1">
                  {isAwaitingDispatch
                    ? "Your withdrawal request is confirmed. Funds will be credited to your USDT (BEP-20) wallet within 10–15 minutes."
                    : "Master Wallet → Unique Relay Wallet → Your Beneficiary Wallet · Checked on BscScan every 10 seconds"}
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                {trackedPayout.status !== "COMPLETED" && trackedPayout.status !== "FAILED" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle px-3 py-1 font-mono-tabular text-xs font-semibold text-heading">
                    <Clock className="h-3.5 w-3.5 text-[#166534] dark:text-[#b8f22c]" />
                    Status check in {nextPollIn}s
                  </span>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void pollWithdrawalStatus(trackedPayout.withdrawalId)}
                  disabled={pollingBsc || trackedPayout.status === "COMPLETED"}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${pollingBsc ? "animate-spin" : ""}`} />
                  Refresh Status
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {isAwaitingDispatch && (
              <div className="flex items-start gap-3 rounded-xl border border-[#166534]/30 bg-[#e6f8b5]/55 p-3.5 text-xs text-[#0a2310] dark:border-[#b8f22c]/35 dark:bg-[#b8f22c]/12 dark:text-[#e6f9b8]">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                <div>
                  <p className="font-bold">
                    Estimated Credit Time: 10–15 Minutes
                  </p>
                  <p className="mt-0.5 opacity-90">
                    Your {formatUsdt(trackedPayout.amountUsdt)} USDT withdrawal to{" "}
                    <span className="font-mono-tabular font-semibold">
                      {truncateMiddle(trackedPayout.destinationAddress, 8, 6)}
                    </span>{" "}
                    is queued for treasury release. This tracker updates automatically every 10
                    seconds as soon as your transfer hits BNB Smart Chain.
                  </p>
                </div>
              </div>
            )}

            {/* 4-Stage Visual Flow */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  step: 1,
                  title: "Email OTP Verified",
                  desc: isAwaitingDispatch ? "Queued · Est. 10–15 mins" : "Funds locked in ledger",
                  done: payoutStepIndex >= 1,
                },
                {
                  step: 2,
                  title: "Hop 1: Master → Unique",
                  desc: trackedPayout.masterTxHash
                    ? truncateMiddle(trackedPayout.relayAddress ?? "", 6, 5)
                    : isAwaitingDispatch
                    ? "Queued for treasury release"
                    : "Dispatching to relay...",
                  done: payoutStepIndex >= 2,
                  txUrl: trackedPayout.masterTxExplorerUrl,
                },
                {
                  step: 3,
                  title: "Hop 2: Unique → You",
                  desc: trackedPayout.userTxHash
                    ? truncateMiddle(trackedPayout.userTxHash, 6, 5)
                    : "Awaiting relay dispatch...",
                  done: payoutStepIndex >= 3,
                  txUrl: trackedPayout.userTxExplorerUrl,
                },
                {
                  step: 4,
                  title: "BscScan Finality",
                  desc: `${trackedPayout.confirmations} / ${trackedPayout.requiredConfirmations} blocks`,
                  done: payoutStepIndex >= 4,
                  txUrl: trackedPayout.userTxExplorerUrl,
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className={`rounded-xl border p-3.5 text-xs ${
                    s.done
                      ? "border-[#166534]/30 bg-[#e6f8b5]/45 dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/10"
                      : "border-hairline bg-subtle/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[10px] font-bold uppercase text-muted">
                      Stage {s.step}
                    </span>
                    {s.done ? (
                      <CheckCircle2 className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-muted" />
                    )}
                  </div>
                  <p className="mt-1.5 font-semibold text-heading">{s.title}</p>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-muted">{s.desc}</p>
                  {s.txUrl && (
                    <a
                      href={s.txUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                    >
                      BscScan <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>

            {/* Confirmation progress bar */}
            {trackedPayout.userTxHash && (
              <div className="space-y-1.5 rounded-xl border border-hairline bg-subtle/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-heading">
                    On-Chain BscScan Confirmation Progress
                  </span>
                  <span className="font-mono-tabular font-bold text-[#166534] dark:text-[#b8f22c]">
                    {trackedPayout.confirmations} / {trackedPayout.requiredConfirmations} blocks (
                    {confirmPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c] transition-all duration-700"
                    style={{ width: `${Math.max(6, confirmPct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-muted">
                  <span>
                    To:{" "}
                    <strong className="font-mono-tabular text-heading">
                      {truncateMiddle(trackedPayout.destinationAddress, 8, 6)}
                    </strong>
                  </span>
                  {trackedPayout.relayAddress && (
                    <span>
                      Unique Relay:{" "}
                      <a
                        href={trackedPayout.relayExplorerUrl ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tabular text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        {truncateMiddle(trackedPayout.relayAddress, 8, 6)}
                      </a>
                    </span>
                  )}
                  {trackedPayout.userTxExplorerUrl && (
                    <a
                      href={trackedPayout.userTxExplorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                    >
                      Inspect Payout TX on BscScan <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {trackedPayout.errorLog && (
              <Alert variant="warning">
                <AlertTitle className="text-xs">Payout Dispatch Notice</AlertTitle>
                <AlertDescription>
                  {trackedPayout.errorLog} — Your funds remain safely reserved in the ledger while
                  treasury processes the dispatch.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
        );
      })()}

      {/* ============ MAIN 2-COLUMN WITHDRAW + BENEFICIARY MANAGEMENT ============ */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Automated Withdraw Form with BscScan Check + Email OTP */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              Automated USDT (BEP-20) Withdrawal
            </CardTitle>
            <CardDescription>
              Min: 10 USDT · Steps: 10, 20 … 100, 200 … 1000 … · 0% Fee · 24h Limit:{" "}
              {String(limits.dailyLimitUsdt ?? "25000.00")} USDT
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleRequestOtp} className="space-y-4">
              {/* Wallet Selector */}
              <div className="space-y-1.5">
                <Label>Withdraw From</Label>
                <Select
                  value={sourceWallet}
                  disabled={Boolean(otpChallenge)}
                  onChange={(e) => {
                    setSourceWallet(e.target.value as "roi" | "referral");
                    setAmount("");
                  }}
                >
                  <option value="roi">
                    ROI Wallet (Trading Profits) — {formatUsdt(balances.roiBalance)} USDT available
                  </option>
                  <option value="referral">
                    Referral Wallet (Team Rewards) — {formatUsdt(balances.referralBalance)} USDT
                    available
                  </option>
                </Select>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-subtle/60 px-3 py-2 text-xs">
                  <span className="text-muted">
                    Selected: <strong className="text-heading">{selectedWalletLabel}</strong>
                  </span>
                  <span className="font-mono-tabular font-bold text-[#166534] dark:text-[#b8f22c]">
                    {formatUsdt(selectedWalletBalance)} USDT available
                  </span>
                </div>
              </div>

              {/* Network + Amount */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select value="BEP20" disabled>
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Amount (USDT)</Label>
                  <Select
                    value={amount}
                    disabled={Boolean(otpChallenge)}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  >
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
                <div className="rounded-xl border border-[#166534]/25 bg-[#e6f8b5]/50 p-3 text-xs text-[#0a2310] dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/10 dark:text-[#e6f9b8]">
                  Withdrawal amount: <strong>{Number(amount).toLocaleString()} USDT</strong> · Fee:{" "}
                  <strong>0%</strong> · You receive:{" "}
                  <strong>
                    {Number(amount).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    USDT
                  </strong>
                  <p className="mt-1.5 text-[11px] font-medium text-[#166534] dark:text-[#b8f22c]">
                    Estimated credit time: 10–15 minutes after OTP confirmation.
                  </p>
                </div>
              )}

              {/* Beneficiary Selector / Inline New Beneficiary */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Beneficiary USDT (BEP-20) Address</Label>
                  {beneficiaries.length > 0 && !otpChallenge && (
                    <div className="inline-flex rounded-full border border-hairline bg-subtle p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setAddressMode("saved");
                          setAddressCheck(null);
                        }}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 ${
                          addressMode === "saved"
                            ? "bg-[#0d2b14] text-[#d5fa69] dark:bg-[#b8f22c] dark:text-[#091a07]"
                            : "text-muted"
                        }`}
                      >
                        Saved ({beneficiaries.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddressMode("new");
                          setDestinationAddress("");
                          setBeneficiaryLabel("");
                          setAddressCheck(null);
                        }}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 ${
                          addressMode === "new"
                            ? "bg-[#0d2b14] text-[#d5fa69] dark:bg-[#b8f22c] dark:text-[#091a07]"
                            : "text-muted"
                        }`}
                      >
                        + New Address
                      </button>
                    </div>
                  )}
                </div>

                {addressMode === "saved" && beneficiaries.length > 0 ? (
                  <Select
                    value={destinationAddress}
                    disabled={Boolean(otpChallenge)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestinationAddress(val);
                      const matched = beneficiaries.find((b) => b.address === val);
                      setBeneficiaryLabel(matched?.label ?? "");
                      setAddressCheck(null);
                    }}
                    required
                  >
                    <option value="">Choose saved beneficiary...</option>
                    {beneficiaries.map((b) => (
                      <option key={b.id} value={b.address}>
                        {b.label || "Beneficiary"} — {truncateMiddle(b.address, 10, 6)}
                        {b.bscscan_verified ? " ✓ BscScan" : ""}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="space-y-2.5">
                    <Input
                      value={beneficiaryLabel}
                      disabled={Boolean(otpChallenge)}
                      onChange={(e) => setBeneficiaryLabel(e.target.value)}
                      placeholder="Beneficiary Name (e.g. My Binance BEP-20)"
                      required={addressMode === "new"}
                    />
                    <div className="flex gap-2">
                      <Input
                        value={destinationAddress}
                        disabled={Boolean(otpChallenge)}
                        onChange={(e) => {
                          setDestinationAddress(e.target.value);
                          setAddressCheck(null);
                        }}
                        placeholder="0x... (USDT BEP-20 BNB Smart Chain address)"
                        className="font-mono-tabular text-xs"
                        required
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0"
                        disabled={verifyingAddress || !destinationAddress.trim() || Boolean(otpChallenge)}
                        onClick={() => void verifyAddressOnBscScan(destinationAddress)}
                      >
                        {verifyingAddress ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" />
                        )}
                        Verify
                      </Button>
                    </div>
                  </div>
                )}

                {/* Live BscScan Address Verification Result Card */}
                {addressCheck && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      addressCheck.valid
                        ? "border-emerald-600/30 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100"
                        : "border-red-600/35 bg-red-50/80 text-red-950 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {addressCheck.valid ? (
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <ShieldX className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold">{addressCheck.reason}</p>
                        {addressCheck.valid && (
                          <p className="font-mono-tabular text-[11px] opacity-85">
                            BscScan Proof: {Number(addressCheck.usdtBalance).toFixed(2)} USDT ·{" "}
                            {Number(addressCheck.bnbBalance).toFixed(4)} BNB ·{" "}
                            {addressCheck.txCount} BSC tx(s)
                          </p>
                        )}
                        {addressCheck.bscScanUrl && (
                          <a
                            href={addressCheck.bscScanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold underline"
                          >
                            View on BscScan <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {!otpChallenge && (
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={
                    sendingOtp ||
                    Boolean(gateway?.migrationPending) ||
                    (addressCheck !== null && !addressCheck.valid)
                  }
                >
                  {sendingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying on BscScan &amp; Sending Email OTP...
                    </>
                  ) : (
                    <>
                      <Mail className="h-4 w-4" />
                      Verify on BscScan &amp; Send Email OTP
                    </>
                  )}
                </Button>
              )}
            </form>

            {/* Step 2: Email OTP Confirmation Box */}
            {otpChallenge && (
              <form
                onSubmit={handleConfirmOtpWithdrawal}
                className="space-y-4 rounded-2xl border border-[#166534]/35 bg-[#e6f8b5]/35 p-4 dark:border-[#b8f22c]/35 dark:bg-[#b8f22c]/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-heading">
                      Email OTP Verification Required
                    </span>
                  </div>
                  <Badge variant={otpSecondsLeft > 60 ? "default" : "warning"}>
                    Expires in {formatCountdown(otpSecondsLeft)}
                  </Badge>
                </div>

                <p className="text-xs text-body">
                  Enter the 6-digit verification code emailed to{" "}
                  <strong className="font-mono-tabular text-heading">
                    {otpChallenge.maskedEmail}
                  </strong>{" "}
                  to release <strong>{Number(amount).toLocaleString()} USDT</strong> to{" "}
                  <strong className="font-mono-tabular">
                    {truncateMiddle(destinationAddress, 8, 6)}
                  </strong>
                  .
                </p>

                {otpChallenge.devOtpCode && (
                  <p className="rounded-lg border border-hairline bg-surface px-3 py-1.5 font-mono-tabular text-xs text-heading">
                    Local Dev OTP: <strong>{otpChallenge.devOtpCode}</strong>
                  </p>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="withdrawal-otp-input">6-Digit Email OTP</Label>
                  <Input
                    id="withdrawal-otp-input"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    className="font-mono-tabular text-center text-lg font-bold tracking-[0.35em]"
                    autoFocus
                    required
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="submit"
                    size="lg"
                    className="flex-1"
                    disabled={submittingWithdraw || otpCode.length !== 6 || otpSecondsLeft <= 0}
                  >
                    {submittingWithdraw ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Confirming Withdrawal Request...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Verify OTP &amp; Submit Withdrawal
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setOtpChallenge(null);
                      setOtpCode("");
                    }}
                    disabled={submittingWithdraw}
                  >
                    Change Details
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Right: Saved Verified Beneficiaries */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              Saved USDT (BEP-20) Beneficiaries
            </CardTitle>
            <CardDescription>
              Every beneficiary address is verified live on BscScan before it can be saved or used
              for withdrawal. Non-USDT-BEP20 addresses are automatically blocked.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleSaveBeneficiary} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Network</Label>
                  <Select value="BEP20" disabled>
                    <option value="BEP20">BEP20 (BNB Smart Chain)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Beneficiary Name</Label>
                  <Input
                    value={newBenLabel}
                    onChange={(e) => setNewBenLabel(e.target.value)}
                    placeholder="Binance / TrustWallet BEP-20"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>USDT (BEP-20) Destination Address</Label>
                <Input
                  value={newBenAddr}
                  onChange={(e) => setNewBenAddr(e.target.value)}
                  placeholder="0x... (BNB Smart Chain BEP-20 address)"
                  className="font-mono-tabular text-xs"
                  required
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={savingBeneficiary || Boolean(gateway?.migrationPending)}
              >
                {savingBeneficiary ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Checking BscScan &amp; Saving...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" /> Verify on BscScan &amp; Save Beneficiary
                  </>
                )}
              </Button>
            </form>

            <div className="space-y-2.5 border-t border-hairline pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Saved Beneficiaries ({beneficiaries.length})
              </p>
              {beneficiaries.length === 0 ? (
                <p className="text-xs text-muted">
                  No beneficiaries saved yet. Verify and save a USDT (BEP-20) wallet above or
                  enter one directly in the withdrawal form.
                </p>
              ) : (
                beneficiaries.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-subtle/60 p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-heading">
                          {b.label || "Saved Beneficiary"}
                        </p>
                        {b.bscscan_verified ? (
                          <Badge variant="verified" className="text-[10px]">
                            BscScan Verified
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-[10px]">
                            Will verify on OTP
                          </Badge>
                        )}
                      </div>
                      <a
                        href={b.explorerUrl || `https://bscscan.com/address/${b.address}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tabular mt-0.5 inline-flex items-center gap-1 text-muted hover:text-[#166534] hover:underline dark:hover:text-[#b8f22c]"
                      >
                        {truncateMiddle(b.address, 10, 8)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-[11px]"
                        disabled={Boolean(otpChallenge)}
                        onClick={() => {
                          setAddressMode("saved");
                          setDestinationAddress(b.address);
                          setBeneficiaryLabel(b.label ?? "");
                          setAddressCheck(null);
                        }}
                      >
                        Use <ArrowRight className="h-3 w-3" />
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveBeneficiary(b.id)}
                        className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-red-500/10 hover:text-red-500"
                        title="Remove beneficiary"
                        aria-label="Remove beneficiary"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ============ WITHDRAWAL HISTORY TABLE ============ */}
      <Card>
        <CardHeader>
          <CardTitle>Withdrawal &amp; 2-Hop Payout History</CardTitle>
          <CardDescription>
            Full on-chain BscScan trail across unique relay wallets and beneficiary transfers
          </CardDescription>
        </CardHeader>
        <CardContent>
          {withdrawals.length === 0 ? (
            <p className="text-sm text-muted">No withdrawal requests submitted yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Beneficiary</TableHead>
                  <TableHead>Unique Relay Wallet</TableHead>
                  <TableHead>BscScan TX Proof</TableHead>
                  <TableHead>Confirmations</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withdrawals.map((wd) => (
                  <TableRow key={wd.id}>
                    <TableCell className="font-mono-tabular text-xs font-semibold text-[#166534] dark:text-[#b8f22c]">
                      {formatUsdt(wd.net_amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      <a
                        href={
                          wd.destinationExplorerUrl ||
                          `https://bscscan.com/address/${wd.destination_address}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-body hover:text-[#166534] hover:underline dark:hover:text-[#b8f22c]"
                      >
                        {truncateMiddle(wd.destination_address, 8, 6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {wd.payout?.relayAddress ? (
                        <a
                          href={wd.payout.relayExplorerUrl ?? "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-muted hover:text-[#166534] hover:underline dark:hover:text-[#b8f22c]"
                        >
                          {truncateMiddle(wd.payout.relayAddress, 7, 5)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs space-y-1">
                      {wd.payout?.masterTxExplorerUrl && (
                        <div>
                          <a
                            href={wd.payout.masterTxExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-muted hover:underline"
                          >
                            Hop 1: {truncateMiddle(wd.payout.masterTxHash!, 6, 4)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                      {wd.tx_hash && wd.explorerTxUrl ? (
                        <div>
                          <a
                            href={wd.explorerTxUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                          >
                            Payout: {truncateMiddle(wd.tx_hash, 6, 4)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-body">
                      {wd.payout
                        ? `${wd.payout.confirmations}/${wd.payout.requiredConfirmations}`
                        : "—"}
                    </TableCell>
                    <TableCell className="space-y-1">
                      <StatusBadge status={wd.status} />
                      {(wd.status === "Pending" || wd.status === "Under Review") && (
                        <p className="text-[10px] font-medium text-muted">
                          Est. credit: 10–15 mins
                        </p>
                      )}
                      {wd.payout && wd.status !== "Completed" && wd.status !== "Rejected" && (
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              setTrackedPayout(wd.payout!);
                              void pollWithdrawalStatus(wd.id);
                            }}
                            className="cursor-pointer text-[11px] font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                          >
                            Track Live (10s)
                          </button>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted">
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
