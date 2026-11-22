"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Coins,
  FolderTree,
  GitBranch,
  History,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  XCircle,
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
import { formatUtcDate } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";

interface MatchingRule {
  id: string;
  ruleName: string;
  policyMode: "cumulative" | "per_level";
  directCountingMode: "exclude_source_branches" | "all_eligible_directs";
  ratioDirectPerActivity: string;
  maxCommissionLevel: number;
  requireActiveDirect: boolean;
  requireKycDirect: boolean;
  requireEmailVerifiedDirect: boolean;
  enforceMatchingForPayout: boolean;
  maxRewardPerActivityUsdt: string | null;
  maxRewardPerUserDailyUsdt: string | null;
  notes: string | null;
}

interface CommissionData {
  matchingRule: MatchingRule;
  summary: {
    totalProposedAmount: string;
    eligibleRewardsAmount: string;
    pendingRewardsAmount: string;
    approvedRewardsAmount: string;
    rejectedRewardsAmount: string;
    reversedRewardsAmount: string;
    unqualifiedRewardsAmount: string;
    suspendedRewardsAmount: string;
    totalRecords: number;
  };
  levelBreakdown: Array<{
    level: number;
    proposedPercentage: string;
    approvedPercentage: string;
    isActive: boolean;
    rewardCount: number;
    proposedTotal: string;
    pendingTotal: string;
    approvedTotal: string;
    unqualifiedTotal: string;
    rejectedTotal: string;
    reversedTotal: string;
  }>;
  rewards: Array<{
    id: string;
    userId: string;
    memberId: string;
    userName: string;
    userEmail: string;
    rewardSource: string;
    commissionLevel: number;
    rewardRatePercent: string;
    eligibleActivityReference: string;
    activityStatus: string;
    matchingRequirement: number;
    matchingDirectCount: number;
    matchingStatus: string;
    policyMode: string;
    fundingSource: string;
    proposedAmount: string;
    amount: string;
    approvalStatus: string;
    isEligibleForPayout: boolean;
    ineligibilityReasons: string[];
    timestamp: string;
  }>;
  recentApprovals: Array<{
    id: string;
    reward_id: string;
    decision: string;
    previous_status: string;
    new_status: string;
    amount: string;
    funding_source_reference: string;
    matching_status_at_decision: string;
    reason: string | null;
    beneficiary_member_id: string;
    decided_by_email: string;
    created_at: string;
  }>;
  recentActivities: Array<{
    id: string;
    user_id: string;
    member_id: string;
    full_name: string;
    email: string;
    activity_reference_id: string;
    activity_type: string;
    funding_source_reference: string;
    eligible_amount: string;
    status: string;
    reversal_reason: string | null;
    created_at: string;
  }>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  capabilities: {
    canManageCommissions: boolean;
    canManageMatchingRules: boolean;
    canManageEligibility: boolean;
    isReadOnly: boolean;
  };
}

export default function AdminCommissionManagementPage() {
  const [data, setData] = useState<CommissionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState("");
  const [level, setLevel] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rewardStatus, setRewardStatus] = useState("");
  const [qualificationStatus, setQualificationStatus] = useState("");
  const [page, setPage] = useState(1);

  // Policy Config Form State
  const [policyForm, setPolicyForm] = useState<{
    policyMode: "cumulative" | "per_level";
    directCountingMode: "exclude_source_branches" | "all_eligible_directs";
    ratioDirectPerActivity: string;
    requireActiveDirect: boolean;
    requireKycDirect: boolean;
    requireEmailVerifiedDirect: boolean;
    enforceMatchingForPayout: boolean;
    maxRewardPerActivityUsdt: string;
    maxRewardPerUserDailyUsdt: string;
  } | null>(null);

  const load = useCallback(
    async (targetPage = 1) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (userSearch.trim()) qs.set("user", userSearch.trim());
        if (level && level !== "all") qs.set("level", level);
        if (dateFrom) qs.set("dateFrom", dateFrom);
        if (dateTo) qs.set("dateTo", dateTo);
        if (rewardStatus) qs.set("rewardStatus", rewardStatus);
        if (qualificationStatus) qs.set("qualificationStatus", qualificationStatus);
        qs.set("page", String(targetPage));
        qs.set("limit", "30");

        const res = await fetch(`/api/admin/referrals/commissions?${qs.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Failed to load commission records.");
          return;
        }
        setData(json);
        setPage(json.pagination?.page ?? targetPage);
        if (json.matchingRule) {
          const r: MatchingRule = json.matchingRule;
          setPolicyForm({
            policyMode: r.policyMode,
            directCountingMode: r.directCountingMode,
            ratioDirectPerActivity: r.ratioDirectPerActivity,
            requireActiveDirect: r.requireActiveDirect,
            requireKycDirect: r.requireKycDirect,
            requireEmailVerifiedDirect: r.requireEmailVerifiedDirect,
            enforceMatchingForPayout: r.enforceMatchingForPayout,
            maxRewardPerActivityUsdt: r.maxRewardPerActivityUsdt ?? "",
            maxRewardPerUserDailyUsdt: r.maxRewardPerUserDailyUsdt ?? "",
          });
        }
      } catch {
        setError("Network error while loading Commission Management.");
      } finally {
        setLoading(false);
      }
    },
    [userSearch, level, dateFrom, dateTo, rewardStatus, qualificationStatus]
  );

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (userSearch.trim()) qs.set("user", userSearch.trim());
    if (level && level !== "all") qs.set("level", level);
    if (dateFrom) qs.set("dateFrom", dateFrom);
    if (dateTo) qs.set("dateTo", dateTo);
    if (rewardStatus) qs.set("rewardStatus", rewardStatus);
    if (qualificationStatus) qs.set("qualificationStatus", qualificationStatus);
    qs.set("page", "1");
    qs.set("limit", "30");

    fetch(`/api/admin/referrals/commissions?${qs.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Failed to load commission records.");
          setLoading(false);
          return;
        }
        setData(json);
        setPage(json.pagination?.page ?? 1);
        if (json.matchingRule) {
          const r: MatchingRule = json.matchingRule;
          setPolicyForm({
            policyMode: r.policyMode,
            directCountingMode: r.directCountingMode,
            ratioDirectPerActivity: r.ratioDirectPerActivity,
            requireActiveDirect: r.requireActiveDirect,
            requireKycDirect: r.requireKycDirect,
            requireEmailVerifiedDirect: r.requireEmailVerifiedDirect,
            enforceMatchingForPayout: r.enforceMatchingForPayout,
            maxRewardPerActivityUsdt: r.maxRewardPerActivityUsdt ?? "",
            maxRewardPerUserDailyUsdt: r.maxRewardPerUserDailyUsdt ?? "",
          });
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while loading Commission Management.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userSearch, level, dateFrom, dateTo, rewardStatus, qualificationStatus]);

  async function postAction(payload: Record<string, unknown>, successMsg: string) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/referrals/commissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Commission action failed.");
      return;
    }
    setNotice(successMsg);
    await load(page);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/20 bg-[#e6f8b5] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#0d3116] dark:border-[#b8f22c]/25 dark:bg-[#b8f22c]/12 dark:text-[#ccf852]">
            <Coins className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Referral Management → Commission Management
          </div>
          <h1 className="font-display mt-2 text-2xl font-bold text-heading sm:text-3xl">
            Commission &amp; Matching Policy Management
          </h1>
          <p className="text-sm text-muted">
            Govern proposed 7-level commissions, configurable matching rules, compliance eligibility
            checks, financial settlements, and immutable approval audit trails.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/referrals">
              <GitBranch className="h-4 w-4" /> Level Rates
            </Link>
          </Button>
          <Button
            size="sm"
            className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
            asChild
          >
            <Link href="/admin/referrals/hierarchy">
              <FolderTree className="h-4 w-4" /> Complete Hierarchy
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

      {/* Summary KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          {
            label: "Total Proposed",
            val: `${data?.summary.totalProposedAmount ?? "0.00"} USDT`,
            cls: "text-[#166534] dark:text-[#b8f22c]",
          },
          {
            label: "Eligible Rewards",
            val: `${data?.summary.eligibleRewardsAmount ?? "0.00"} USDT`,
            cls: "text-[#166534] dark:text-[#b8f22c]",
          },
          {
            label: "Pending Rewards",
            val: `${data?.summary.pendingRewardsAmount ?? "0.00"} USDT`,
            cls: "text-amber-700 dark:text-amber-300",
          },
          {
            label: "Approved / Credited",
            val: `${data?.summary.approvedRewardsAmount ?? "0.00"} USDT`,
            cls: "text-emerald-700 dark:text-emerald-400",
          },
          {
            label: "Unqualified",
            val: `${data?.summary.unqualifiedRewardsAmount ?? "0.00"} USDT`,
            cls: "text-slate-700 dark:text-slate-300",
          },
          {
            label: "Rejected Rewards",
            val: `${data?.summary.rejectedRewardsAmount ?? "0.00"} USDT`,
            cls: "text-red-700 dark:text-red-400",
          },
          {
            label: "Reversed Rewards",
            val: `${data?.summary.reversedRewardsAmount ?? "0.00"} USDT`,
            cls: "text-rose-700 dark:text-rose-400",
          },
        ].map((c) => (
          <Card key={c.label} className="bg-white dark:bg-surface">
            <CardHeader className="pb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {c.label}
              </span>
            </CardHeader>
            <CardContent>
              <p className={`font-mono-tabular text-lg font-bold ${c.cls}`}>{c.val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Super Admin Matching Policy Configurator */}
      {policyForm && (
        <Card className="border-hairline bg-surface">
          <div className="h-1 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-heading">
                  <Settings2 className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                  Matching Qualification Policy Configuration
                </CardTitle>
                <CardDescription>
                  Explicitly configure cumulative matching vs. separate per-level matching (never
                  silently mixed) and payout governance limits.
                </CardDescription>
              </div>
              <Badge variant="outline" className="border-amber-400 text-amber-800 dark:text-amber-300">
                Active Mode: {policyForm.policyMode === "cumulative" ? "Cumulative (L1–L7)" : "Separate Per-Level"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Matching Calculation Method
                </label>
                <Select
                  value={policyForm.policyMode}
                  disabled={!data?.capabilities.canManageMatchingRules}
                  onChange={(e) =>
                    setPolicyForm((p) =>
                      p ? { ...p, policyMode: e.target.value as "cumulative" | "per_level" } : p
                    )
                  }
                >
                  <option value="cumulative">Cumulative Across Levels (L1–L7)</option>
                  <option value="per_level">Separate Matching by Commission Level</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Direct Referral Counting Basis
                </label>
                <Select
                  value={policyForm.directCountingMode}
                  disabled={!data?.capabilities.canManageMatchingRules}
                  onChange={(e) =>
                    setPolicyForm((p) =>
                      p
                        ? {
                            ...p,
                            directCountingMode: e.target.value as
                              | "exclude_source_branches"
                              | "all_eligible_directs",
                          }
                        : p
                    )
                  }
                >
                  <option value="exclude_source_branches">Additional Directs (Exclude Source Branches)</option>
                  <option value="all_eligible_directs">All Eligible Direct Referrals</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Directs Required per Activity
                </label>
                <Input
                  value={policyForm.ratioDirectPerActivity}
                  disabled={!data?.capabilities.canManageMatchingRules}
                  onChange={(e) =>
                    setPolicyForm((p) =>
                      p ? { ...p, ratioDirectPerActivity: e.target.value } : p
                    )
                  }
                  className="font-mono-tabular"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Max Reward / Activity (USDT)
                </label>
                <Input
                  value={policyForm.maxRewardPerActivityUsdt}
                  disabled={!data?.capabilities.canManageMatchingRules}
                  placeholder="No cap"
                  onChange={(e) =>
                    setPolicyForm((p) =>
                      p ? { ...p, maxRewardPerActivityUsdt: e.target.value } : p
                    )
                  }
                  className="font-mono-tabular"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Daily User Payout Cap (USDT)
                </label>
                <Input
                  value={policyForm.maxRewardPerUserDailyUsdt}
                  disabled={!data?.capabilities.canManageMatchingRules}
                  placeholder="No cap"
                  onChange={(e) =>
                    setPolicyForm((p) =>
                      p ? { ...p, maxRewardPerUserDailyUsdt: e.target.value } : p
                    )
                  }
                  className="font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-3">
              <div className="flex flex-wrap gap-4 text-xs text-body">
                {[
                  { key: "requireActiveDirect" as const, label: "Require Active Directs" },
                  { key: "requireKycDirect" as const, label: "Require KYC Verified Directs" },
                  { key: "requireEmailVerifiedDirect" as const, label: "Require Email Verified Directs" },
                  { key: "enforceMatchingForPayout" as const, label: "Enforce Matching Qualification on Payout" },
                ].map((opt) => (
                  <label key={opt.key} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={policyForm[opt.key]}
                      disabled={!data?.capabilities.canManageMatchingRules}
                      onChange={(e) =>
                        setPolicyForm((p) => (p ? { ...p, [opt.key]: e.target.checked } : p))
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {data?.capabilities.canManageMatchingRules && (
                <Button
                  size="sm"
                  className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
                  onClick={() =>
                    void postAction(
                      {
                        action: "update_matching_rule",
                        policyMode: policyForm.policyMode,
                        directCountingMode: policyForm.directCountingMode,
                        ratioDirectPerActivity: policyForm.ratioDirectPerActivity,
                        requireActiveDirect: policyForm.requireActiveDirect,
                        requireKycDirect: policyForm.requireKycDirect,
                        requireEmailVerifiedDirect: policyForm.requireEmailVerifiedDirect,
                        enforceMatchingForPayout: policyForm.enforceMatchingForPayout,
                        maxRewardPerActivityUsdt: policyForm.maxRewardPerActivityUsdt.trim() || null,
                        maxRewardPerUserDailyUsdt: policyForm.maxRewardPerUserDailyUsdt.trim() || null,
                      },
                      "Matching qualification policy saved and network recalculated."
                    )
                  }
                >
                  <ShieldCheck className="h-4 w-4" /> Save Policy &amp; Recalculate Network
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Level-Wise Commission Breakdown */}
      <Card className="bg-white dark:bg-surface">
        <CardHeader>
          <CardTitle className="text-base">Level-Wise Commission Breakdown (Levels 1–7)</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Level</TableHead>
                <TableHead>Proposed Rate</TableHead>
                <TableHead>Active Rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Proposed Total</TableHead>
                <TableHead>Pending</TableHead>
                <TableHead>Unqualified</TableHead>
                <TableHead>Approved / Credited</TableHead>
                <TableHead>Rejected / Reversed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.levelBreakdown.map((l) => (
                <TableRow key={l.level}>
                  <TableCell className="font-mono-tabular text-xs font-bold text-heading">
                    Level {l.level}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs text-muted">
                    {Number(l.proposedPercentage)}%
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs font-semibold">
                    {Number(l.approvedPercentage)}%
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={l.isActive ? "active" : "draft"} />
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">{l.proposedTotal} USDT</TableCell>
                  <TableCell className="font-mono-tabular text-xs text-amber-700 dark:text-amber-300">
                    {l.pendingTotal} USDT
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs text-muted">
                    {l.unqualifiedTotal} USDT
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {l.approvedTotal} USDT
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs text-red-700 dark:text-red-400">
                    {l.rejectedTotal} / {l.reversedTotal} USDT
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Filters & Complete 10-Column Reward Records Table */}
      <Card className="bg-white dark:bg-surface">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Commission Records &amp; Settlement Queue</CardTitle>
              <CardDescription>
                Every reward tracks User ID, source, level, eligible activity ref, matching
                requirement &amp; status, funding source, amount, approval status, and timestamp.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => void load(1)}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <Input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Filter by User ID, Email, Activity Ref..."
            />
            <Select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="all">All Levels</option>
              {[1, 2, 3, 4, 5, 6, 7].map((lvl) => (
                <option key={lvl} value={String(lvl)}>
                  Level {lvl}
                </option>
              ))}
            </Select>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            <Select value={rewardStatus} onChange={(e) => setRewardStatus(e.target.value)}>
              <option value="">All Reward Statuses</option>
              <option value="pending">Pending</option>
              <option value="unqualified">Unqualified</option>
              <option value="credited">Credited</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="reversed">Reversed</option>
              <option value="suspended">Suspended</option>
            </Select>
            <Select
              value={qualificationStatus}
              onChange={(e) => setQualificationStatus(e.target.value)}
            >
              <option value="">All Qualification Statuses</option>
              <option value="Qualified">Qualified</option>
              <option value="Partially Qualified">Partially Qualified</option>
              <option value="Not Qualified">Not Qualified</option>
              <option value="Under Review">Under Review</option>
              <option value="Suspended">Suspended</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-muted">Loading commission records...</p>
          ) : !data || data.rewards.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              No commission records match the current filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User ID</TableHead>
                    <TableHead>Reward Source</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Eligible Activity Ref</TableHead>
                    <TableHead>Matching Req</TableHead>
                    <TableHead>Matching Status</TableHead>
                    <TableHead>Funding Source</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Approval Status</TableHead>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rewards.map((rw) => (
                    <TableRow key={rw.id}>
                      <TableCell className="text-xs">
                        <p className="font-mono-tabular font-bold text-[#166534] dark:text-[#b8f22c]">
                          {rw.memberId}
                        </p>
                        <p className="text-[11px] text-muted">{rw.userEmail}</p>
                      </TableCell>
                      <TableCell className="text-xs max-w-[180px] truncate" title={rw.rewardSource}>
                        {rw.rewardSource}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs font-semibold">
                        L{rw.commissionLevel} ({rw.rewardRatePercent}%)
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-mono-tabular">{rw.eligibleActivityReference}</p>
                        <span className="text-[10px] uppercase text-muted">{rw.activityStatus}</span>
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {rw.matchingDirectCount} / {rw.matchingRequirement}
                        <p className="text-[10px] text-muted">{rw.policyMode}</p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={rw.matchingStatus} />
                      </TableCell>
                      <TableCell className="text-xs text-body">{rw.fundingSource}</TableCell>
                      <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatUsdt(rw.amount, 4)} USDT
                      </TableCell>
                      <TableCell className="space-y-1">
                        <StatusBadge status={rw.approvalStatus} />
                        {rw.ineligibilityReasons.length > 0 && rw.approvalStatus !== "credited" && (
                          <p
                            className="max-w-[160px] truncate text-[10px] text-amber-700 dark:text-amber-300"
                            title={rw.ineligibilityReasons.join(" | ")}
                          >
                            {rw.ineligibilityReasons[0]}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(rw.timestamp)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {data.capabilities.canManageCommissions &&
                            (rw.approvalStatus === "pending" ||
                              rw.approvalStatus === "unqualified") && (
                              <>
                                <Button
                                  size="sm"
                                  variant="success"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() =>
                                    void postAction(
                                      {
                                        action: "review_reward",
                                        rewardId: rw.id,
                                        decision: "approve_and_credit",
                                      },
                                      "Reward approved and credited to user Referral Wallet."
                                    )
                                  }
                                >
                                  <CheckCircle2 className="h-3 w-3" /> Credit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() =>
                                    void postAction(
                                      {
                                        action: "review_reward",
                                        rewardId: rw.id,
                                        decision: "reject",
                                        reason: "Rejected by Commission Management review",
                                      },
                                      "Reward rejected and logged in immutable audit trail."
                                    )
                                  }
                                >
                                  <XCircle className="h-3 w-3" /> Reject
                                </Button>
                              </>
                            )}
                          {data.capabilities.canManageCommissions &&
                            rw.approvalStatus === "credited" && (
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 px-2 text-[11px]"
                                onClick={() =>
                                  void postAction(
                                    {
                                      action: "review_reward",
                                      rewardId: rw.id,
                                      decision: "reverse",
                                      reason: "Reversed via Commission Management audit",
                                    },
                                    "Credited reward reversed via double-entry ledger."
                                  )
                                }
                              >
                                <RotateCcw className="h-3 w-3" /> Reverse
                              </Button>
                            )}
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

      {/* Immutable Financial Approval Audit Trail & Recent Activities */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
              Immutable Financial Approval Trail
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!data || data.recentApprovals.length === 0 ? (
              <p className="text-sm text-muted">No reward approval decisions recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Decision</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentApprovals.slice(0, 15).map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono-tabular text-xs font-semibold">
                        {a.beneficiary_member_id}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={a.decision} />
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {formatUsdt(a.amount, 4)} USDT
                      </TableCell>
                      <TableCell className="text-xs text-muted">{a.decided_by_email}</TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(a.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle className="text-base">Verified Revenue Activity Ledger</CardTitle>
            <CardDescription>
              Reversing or invalidating an activity immediately recalculates ancestor matching requirements.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.recentActivities.length === 0 ? (
              <p className="text-sm text-muted">No revenue activities recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Control</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentActivities.slice(0, 15).map((act) => (
                    <TableRow key={act.id}>
                      <TableCell className="font-mono-tabular text-xs font-semibold">
                        {act.member_id}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {act.activity_reference_id}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {formatUsdt(act.eligible_amount)} USDT
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={act.status} />
                      </TableCell>
                      <TableCell>
                        {data.capabilities.canManageEligibility && act.status === "eligible" && (
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 px-2 text-[11px]"
                            onClick={() =>
                              void postAction(
                                {
                                  action: "reverse_activity",
                                  activityId: act.id,
                                  targetStatus: "reversed",
                                  reason: "Activity reversed by compliance review",
                                },
                                "Activity reversed and ancestor matching recalculated."
                              )
                            }
                          >
                            Reverse
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
