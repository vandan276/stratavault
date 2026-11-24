"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Award,
  Check,
  CheckCircle2,
  Copy,
  FolderTree,
  GitBranch,
  History,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Target,
  UserCheck,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

interface LevelMatchingBreakdown {
  level: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  eligibleDirectCount: number;
  additionalRequired: number;
  status: string;
}

interface ReferralDashboardData {
  referralCode: string;
  referralUrl: string;
  hasDepositedOrInvested?: boolean;
  directReferrals: number;
  totalNetworkMembers: number;
  approvedRewardsTotal: string;
  pendingRewardsTotal: string;
  unqualifiedRewardsTotal: string;
  reversedRewardsTotal: string;
  programActive: boolean;
  matching: {
    policyMode: "cumulative" | "per_level";
    directCountingMode: "exclude_source_branches" | "all_eligible_directs";
    ratioDirectPerActivity: string;
    enforceMatchingForPayout: boolean;
    totalDirectReferrals: number;
    eligibleDirectReferrals: number;
    totalDownlineMembers: number;
    eligibleDownlineActivity: number;
    matchingRequirement: number;
    additionalReferralsRequired: number;
    matchingQualificationStatus: string;
    approvedRewardsTotal: string;
    pendingRewardsTotal: string;
    unqualifiedRewardsTotal: string;
    levelBreakdown: LevelMatchingBreakdown[];
    lastCalculatedAt: string;
  };
  levelSummary: Array<{
    level: number;
    isActive: boolean;
    proposedPercentage: string;
    approvedPercentage: string;
    memberCount: number;
    verifiedMemberCount: number;
    eligibleActivityCount: number;
    matchingRequirement: number;
    matchingStatus: string;
    approvedRewardsTotal: string;
  }>;
  directReferralList: Array<{
    memberIdentifier: string;
    kycVerified: boolean;
    joinedAt: string;
    branchMembers: number;
    branchActivityCount: number;
    countsAsAdditionalMatchingDirect: boolean;
  }>;
  treeNodes: Array<{
    id: string;
    level: number;
    memberIdentifier: string;
    branchIdentifier: string | null;
    status: string;
    kycVerified: boolean;
    joinedAt: string;
  }>;
  downlineActivity: Array<{
    id: string;
    level: number;
    memberIdentifier: string;
    activityReferenceId: string;
    activityType: string;
    eligibleAmount: string;
    status: string;
    createdAt: string;
  }>;
  rewardsHistory: Array<{
    id: string;
    level: number;
    activity_reference_id: string;
    activity_type: string;
    funding_source_reference: string;
    reward_rate_percent: string;
    proposed_amount: string;
    reward_amount: string;
    matching_requirement: number;
    matching_direct_count: number;
    matching_status: string;
    policy_mode: string;
    is_eligible_for_payout: boolean | null;
    ineligibility_reasons: string[] | null;
    status: string;
    created_at: string;
  }>;
  qualificationHistory: Array<{
    id: string;
    policy_mode: string;
    eligible_downline_activity_count: number;
    eligible_direct_referral_count: number;
    matching_requirement: number;
    additional_referrals_required: number;
    previous_status: string | null;
    qualification_status: string;
    trigger_event: string;
    created_at: string;
  }>;
}

type DashboardTab = "tree" | "directs" | "activity" | "rewards" | "qualifications";

export default function ReferralsPage() {
  const [data, setData] = useState<ReferralDashboardData | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>("tree");
  const [expandedLevels, setExpandedLevels] = useState<Record<number, boolean>>({ 1: true, 2: true });

  useEffect(() => {
    let active = true;
    fetch("/api/referrals").then(async (res) => {
      if (active && res.ok) setData(await res.json());
    });
    return () => {
      active = false;
    };
  }, []);

  function copyLink() {
    if (!data?.referralUrl) return;
    void navigator.clipboard.writeText(data.referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const matching = data?.matching;
  const progressPct = useMemo(() => {
    if (!matching || matching.matchingRequirement <= 0) return 0;
    return Math.min(
      100,
      Math.round((matching.eligibleDirectReferrals / matching.matchingRequirement) * 100)
    );
  }, [matching]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/20 bg-[#e6f8b5] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#0d3116] dark:border-[#b8f22c]/25 dark:bg-[#b8f22c]/12 dark:text-[#ccf852]">
            <Award className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Royalty 7 · 7-Level Network &amp; Matching Engine
          </div>
          <h1 className="font-display mt-2 text-2xl font-bold text-heading sm:text-3xl">
            Referral &amp; Matching
          </h1>
          <p className="text-sm text-muted">
            Track your authorized 7-level network, matching qualification progress, eligible downline
            revenue activity, and approved rewards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/hierarchy">
              <FolderTree className="h-4 w-4" /> View Team Hierarchy
            </Link>
          </Button>
          {data?.hasDepositedOrInvested && (
            <Badge variant="verified">Funded · Commission Eligible</Badge>
          )}
          {matching && (
            <>
              <Badge variant="outline" className="border-[#166534]/30 text-[#0d3116] dark:border-[#b8f22c]/35 dark:text-[#ccf852]">
                Policy: {matching.policyMode === "cumulative" ? "Cumulative Matching" : "Per-Level Matching"}
              </Badge>
              <StatusBadge status={matching.matchingQualificationStatus} />
            </>
          )}
        </div>
      </div>

      {data && data.hasDepositedOrInvested === false && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> Deposit or Investment Required to Earn Referral Commissions
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>
              You must deposit or invest any amount before earning referral commissions across
              Levels 1–7. Commissions from downline deposits made while your account has no deposit
              or investment are permanently forfeited and will never be credited later.
            </span>
            <Button size="sm" asChild className="shrink-0">
              <Link href="/dashboard/deposit">Deposit USDT Now</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {data && !data.programActive && (
        <Alert variant="info">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" /> Referral Commission Governance Notice
          </AlertTitle>
          <AlertDescription>
            Proposed 7-level commission rates (5%, 3%, 2%, 1%, 1%, 0.50%, 0.50%) remain inactive
            until legal approval and verification of an independent revenue funding source. You can
            grow your network and track matching readiness anytime.
          </AlertDescription>
        </Alert>
      )}

      {/* Personal Referral Link Card */}
      <Card className="border-hairline bg-surface">
        <CardHeader className="border-b border-hairline bg-gradient-to-r from-[#edf7d6] via-surface to-[#f5f8f1] dark:from-[#15240e] dark:via-surface dark:to-[#111c0b]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-heading">Your Personal Referral Link</CardTitle>
              <CardDescription>
                Direct referrals registered through your link count toward your matching qualification.
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={copyLink}
              className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
            >
              {copied ? <Check className="h-4 w-4 text-amber-300" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied Link" : "Copy Referral URL"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            Referral Code:{" "}
            <span className="font-mono-tabular rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
              {data?.referralCode || "Loading..."}
            </span>
          </p>
          <p className="font-mono-tabular break-all text-xs text-[#166534] dark:text-[#b8f22c]">
            {data?.referralUrl || "—"}
          </p>
        </CardContent>
      </Card>

      {/* 8 Mandatory Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Direct Referrals",
            value: String(matching?.totalDirectReferrals ?? data?.directReferrals ?? 0),
            sub: "Level 1 direct signups",
            icon: Users,
            accent: "text-[#166534] dark:text-[#b8f22c]",
          },
          {
            label: "Eligible Direct Referrals",
            value: String(matching?.eligibleDirectReferrals ?? 0),
            sub:
              matching?.directCountingMode === "exclude_source_branches"
                ? "Additional qualifying directs"
                : "Active qualifying directs",
            icon: UserCheck,
            accent: "text-[#166534] dark:text-[#b8f22c]",
          },
          {
            label: "Total Downline Members",
            value: String(matching?.totalDownlineMembers ?? data?.totalNetworkMembers ?? 0),
            sub: "All authorized generations",
            icon: GitBranch,
            accent: "text-emerald-700 dark:text-emerald-400",
          },
          {
            label: "Eligible Downline Activity",
            value: String(matching?.eligibleDownlineActivity ?? 0),
            sub: "Verified revenue events",
            icon: Activity,
            accent: "text-amber-700 dark:text-amber-300",
          },
          {
            label: "Additional Referrals Required",
            value: String(matching?.additionalReferralsRequired ?? 0),
            sub:
              (matching?.additionalReferralsRequired ?? 0) === 0
                ? "Requirement satisfied"
                : "Needed to reach Qualified",
            icon: Target,
            accent:
              (matching?.additionalReferralsRequired ?? 0) > 0
                ? "text-amber-700 dark:text-amber-300"
                : "text-emerald-700 dark:text-emerald-400",
          },
          {
            label: "Matching Qualification",
            value: matching?.matchingQualificationStatus ?? "Not Qualified",
            isBadge: true,
            sub:
              matching?.policyMode === "per_level"
                ? "Evaluated per level (L1–L7)"
                : "Cumulative across L1–L7",
            icon: ShieldCheck,
            accent: "text-[#166534] dark:text-[#b8f22c]",
          },
          {
            label: "Approved Rewards",
            value: `${data?.approvedRewardsTotal ?? "0.00"} USDT`,
            sub: "Credited after compliance check",
            icon: CheckCircle2,
            accent: "text-emerald-700 dark:text-emerald-400",
          },
          {
            label: "Pending Rewards",
            value: `${data?.pendingRewardsTotal ?? "0.00"} USDT`,
            sub:
              Number(data?.unqualifiedRewardsTotal ?? "0") > 0
                ? `Unqualified: ${data?.unqualifiedRewardsTotal} USDT`
                : "Awaiting funding & audit approval",
            icon: Award,
            accent: "text-amber-700 dark:text-amber-300",
          },
        ].map((card) => (
          <Card
            key={card.label}
            className="border-slate-200/90 bg-white shadow-sm dark:border-hairline dark:bg-surface"
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {card.label}
              </span>
              <card.icon className={`h-4 w-4 ${card.accent}`} />
            </CardHeader>
            <CardContent className="space-y-1">
              {card.isBadge ? (
                <div className="pt-0.5">
                  <StatusBadge status={card.value} />
                </div>
              ) : (
                <p className={`font-mono-tabular text-2xl font-bold ${card.accent}`}>
                  {card.value}
                </p>
              )}
              <p className="text-[11px] text-muted">{card.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Visual Matching Progress Component */}
      <Card className="overflow-hidden border-hairline bg-surface">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-heading">
                <Target className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
                Referral Matching Qualification Progress
              </CardTitle>
              <CardDescription>
                For every eligible downline revenue activity, {matching?.ratioDirectPerActivity ?? "1"} additional
                eligible direct referral is required. Rewards are never auto-paid and remain subject to
                verified funding pool, compliance, and financial limit checks.
              </CardDescription>
            </div>
            {matching && <StatusBadge status={matching.matchingQualificationStatus} />}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-hairline dark:bg-subtle/60">
              <p className="text-xs font-medium text-muted">Eligible Downline Activity</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-heading">
                {matching?.eligibleDownlineActivity ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[#166534]/20 bg-[#edf7d6]/65 p-4 dark:border-[#b8f22c]/25 dark:bg-[#15240e]">
              <p className="text-xs font-medium text-[#166534] dark:text-[#b8f22c]">
                Required Direct Referrals
              </p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-[#0d3116] dark:text-[#ccf852]">
                {matching?.matchingRequirement ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-950/20">
              <p className="text-xs font-medium text-amber-900 dark:text-amber-300">
                Eligible Direct Referrals
              </p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-amber-800 dark:text-amber-200">
                {matching?.eligibleDirectReferrals ?? 0}
              </p>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-heading">
                Matching progress:{" "}
                <span className="font-mono-tabular text-[#166534] dark:text-[#b8f22c]">
                  {matching?.eligibleDirectReferrals ?? 0} / {matching?.matchingRequirement ?? 0}
                </span>
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-muted">
                {matching && matching.matchingRequirement > 0 ? `${progressPct}% Complete` : "No active downline requirement yet"}
              </span>
            </div>
            <div className="h-3.5 w-full overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-hairline dark:bg-subtle">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex flex-col gap-1 pt-1 text-xs sm:flex-row sm:items-center sm:justify-between">
              <p className="font-medium text-body">
                {matching && matching.matchingRequirement === 0 ? (
                  "No eligible downline revenue activity recorded yet."
                ) : matching && matching.additionalReferralsRequired > 0 ? (
                  <>
                    Remaining requirement:{" "}
                    <strong className="text-amber-800 dark:text-amber-300">
                      {matching.additionalReferralsRequired} additional eligible direct{" "}
                      {matching.additionalReferralsRequired === 1 ? "referral" : "referrals"} required
                    </strong>{" "}
                    to reach full matching qualification.
                  </>
                ) : (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Matching referral requirement met. Eligible rewards await compliance and funding approval.
                  </span>
                )}
              </p>
              {matching?.lastCalculatedAt && (
                <span className="text-[11px] text-muted">
                  Updated {formatUtcDate(matching.lastCalculatedAt)}
                </span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabbed Detail Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        {[
          { id: "tree" as const, label: "Referral Tree & Levels", icon: Layers },
          { id: "directs" as const, label: `Direct Referrals (${data?.directReferralList.length ?? 0})`, icon: Users },
          { id: "activity" as const, label: `Downline Activity (${data?.downlineActivity.length ?? 0})`, icon: Activity },
          { id: "rewards" as const, label: `Reward History (${data?.rewardsHistory.length ?? 0})`, icon: Award },
          { id: "qualifications" as const, label: `Qualification History (${data?.qualificationHistory.length ?? 0})`, icon: History },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? "border-[#0d2b14] bg-[#0d2b14] text-[#d5fa69] shadow-sm dark:border-[#b8f22c] dark:bg-[#b8f22c] dark:text-[#091a07]"
                : "border-hairline bg-white text-body hover:bg-slate-50 dark:bg-surface dark:hover:bg-subtle"
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Referral Tree & Level-Wise Counts */}
      {activeTab === "tree" && (
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              7-Level Referral Tree &amp; Level-Wise Breakdown
            </CardTitle>
            <CardDescription>
              Scoped strictly to your authorized referral network. Downstream personal details are
              redacted to protect member privacy.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {data?.levelSummary.map((lvl) => {
                const nodes = data.treeNodes.filter((n) => n.level === lvl.level);
                const isOpen = Boolean(expandedLevels[lvl.level]);
                return (
                  <div
                    key={lvl.level}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5 dark:border-hairline dark:bg-subtle/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-heading">
                        Level {lvl.level}
                      </span>
                      <Badge variant={lvl.isActive ? "verified" : "secondary"}>
                        {lvl.isActive
                          ? `${Number(lvl.approvedPercentage)}% Active`
                          : `${Number(lvl.proposedPercentage)}% Proposed`}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <p className="text-[11px] text-muted">Members</p>
                        <p className="font-mono-tabular font-bold text-heading">{lvl.memberCount}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted">Eligible Activity</p>
                        <p className="font-mono-tabular font-bold text-amber-700 dark:text-amber-300">
                          {lvl.eligibleActivityCount}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">Approved:</span>
                      <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                        {lvl.approvedRewardsTotal} USDT
                      </span>
                    </div>
                    {matching?.policyMode === "per_level" && lvl.eligibleActivityCount > 0 && (
                      <div className="pt-1">
                        <StatusBadge status={lvl.matchingStatus} />
                      </div>
                    )}
                    {nodes.length > 0 && (
                      <div className="border-t border-hairline pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLevels((prev) => ({
                              ...prev,
                              [lvl.level]: !prev[lvl.level],
                            }))
                          }
                          className="cursor-pointer text-[11px] font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                        >
                          {isOpen ? "Hide members" : `Show ${nodes.length} members`}
                        </button>
                        {isOpen && (
                          <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                            {nodes.map((n) => (
                              <div
                                key={n.id}
                                className="flex items-center justify-between rounded-md bg-white px-2 py-1 text-[11px] border border-hairline dark:bg-surface"
                              >
                                <span className="font-mono-tabular font-medium text-heading">
                                  ├── {n.memberIdentifier}
                                </span>
                                <span className="text-[10px] text-muted">
                                  Active
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 2: Direct Referral List */}
      {activeTab === "directs" && (
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle>Direct Referral List (Level 1)</CardTitle>
            <CardDescription>
              Anonymized summary of your Level 1 referrals and their matching eligibility contribution.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.directReferralList.length === 0 ? (
              <p className="text-sm text-muted">No direct referrals registered yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member Code</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Branch Members</TableHead>
                    <TableHead>Branch Activity</TableHead>
                    <TableHead>Matching Role</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.directReferralList.map((d) => (
                    <TableRow key={d.memberIdentifier + d.joinedAt}>
                      <TableCell className="font-mono-tabular text-xs font-semibold text-[#166534] dark:text-[#b8f22c]">
                        {d.memberIdentifier}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(d.joinedAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status="active" />
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">{d.branchMembers}</TableCell>
                      <TableCell className="font-mono-tabular text-xs">{d.branchActivityCount}</TableCell>
                      <TableCell>
                        <Badge variant={d.countsAsAdditionalMatchingDirect ? "verified" : "secondary"}>
                          {d.countsAsAdditionalMatchingDirect
                            ? "Qualifying Direct"
                            : "Activity Origin Branch"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: Downline Activity */}
      {activeTab === "activity" && (
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle>Downline Eligible Activity Feed</CardTitle>
            <CardDescription>
              Revenue-generating activity within your 7-level network. Reversed or ineligible events
              are excluded from qualification.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.downlineActivity.length === 0 ? (
              <p className="text-sm text-muted">No downline revenue activity recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Level</TableHead>
                    <TableHead>Member Code</TableHead>
                    <TableHead>Activity Reference</TableHead>
                    <TableHead>Activity Type</TableHead>
                    <TableHead>Eligible Base</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.downlineActivity.map((act) => (
                    <TableRow key={act.id}>
                      <TableCell className="font-mono-tabular text-xs font-semibold">
                        L{act.level}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">{act.memberIdentifier}</TableCell>
                      <TableCell className="font-mono-tabular text-xs text-muted">
                        {act.activityReferenceId}
                      </TableCell>
                      <TableCell className="text-xs capitalize">
                        {act.activityType.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs font-medium">
                        {act.eligibleAmount} USDT
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={act.status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(act.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: Reward History */}
      {activeTab === "rewards" && (
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle>Referral Reward History</CardTitle>
            <CardDescription>
              Every reward records its level, activity reference, matching status, verified funding
              source, and approval state.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.rewardsHistory.length === 0 ? (
              <p className="text-sm text-muted">No referral rewards recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Level</TableHead>
                    <TableHead>Activity Ref &amp; Type</TableHead>
                    <TableHead>Matching</TableHead>
                    <TableHead>Funding Source</TableHead>
                    <TableHead>Rate / Amount</TableHead>
                    <TableHead>Approval Status</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rewardsHistory.map((rw) => (
                    <TableRow key={rw.id}>
                      <TableCell className="font-mono-tabular text-xs font-semibold text-[#166534] dark:text-[#b8f22c]">
                        L{rw.level}
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-mono-tabular font-medium text-heading">
                          {rw.activity_reference_id}
                        </p>
                        <p className="text-[11px] capitalize text-muted">
                          {rw.activity_type.replace(/_/g, " ")}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs space-y-1">
                        <StatusBadge status={rw.matching_status} />
                        <p className="font-mono-tabular text-[11px] text-muted">
                          {rw.matching_direct_count} / {rw.matching_requirement} ({rw.policy_mode})
                        </p>
                      </TableCell>
                      <TableCell className="text-xs text-body">
                        {rw.funding_source_reference}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatUsdt(rw.reward_amount, 4)} USDT
                        </p>
                        <p className="text-[11px] text-muted">{rw.reward_rate_percent}%</p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={rw.status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(rw.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: Qualification History */}
      {activeTab === "qualifications" && (
        <Card className="bg-white dark:bg-surface">
          <CardHeader>
            <CardTitle>Matching Qualification History</CardTitle>
            <CardDescription>
              Audit record of every dynamic recalculation as downline activity or direct referrals changed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.qualificationHistory.length === 0 ? (
              <p className="text-sm text-muted">No qualification transitions recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trigger Event</TableHead>
                    <TableHead>Policy</TableHead>
                    <TableHead>Activity / Req</TableHead>
                    <TableHead>Eligible Directs</TableHead>
                    <TableHead>Remaining</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.qualificationHistory.map((q) => (
                    <TableRow key={q.id}>
                      <TableCell className="text-xs font-medium capitalize text-heading">
                        {q.trigger_event.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="text-xs capitalize text-muted">
                        {q.policy_mode.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {q.eligible_downline_activity_count} act · req {q.matching_requirement}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs font-semibold">
                        {q.eligible_direct_referral_count}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {q.additional_referrals_required}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={q.qualification_status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(q.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
