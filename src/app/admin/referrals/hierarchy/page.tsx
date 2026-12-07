"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Coins,
  Download,
  Filter,
  FolderTree,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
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

interface HierarchyNode {
  userId: string;
  memberId: string;
  fullName: string;
  email: string;
  countryCode: string;
  referralCode: string | null;
  registeredAt: string;
  sponsorUserId: string | null;
  sponsorMemberId: string | null;
  sponsorName: string | null;
  networkDepth: number;
  directReferralCount: number;
  eligibleDirectReferralCount: number;
  totalDownlineCount: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  additionalReferralsRequired: number;
  matchingQualificationStatus: string;
  approvedRewardsTotal: string;
  pendingRewardsTotal: string;
  unqualifiedRewardsTotal: string;
  kycStatus: string;
  emailVerified: boolean;
  accountStatus: string;
  hasChildren: boolean;
  ancestorPath?: Array<{
    userId: string;
    memberId: string;
    fullName: string;
    depth: number;
  }>;
}

interface HierarchyAnalytics {
  totalRootUsers: number;
  totalNetworkMembers: number;
  totalDirectReferrals: number;
  qualifiedUsers: number;
  partiallyQualifiedUsers: number;
  unqualifiedUsers: number;
  underReviewUsers: number;
  suspendedUsers: number;
  totalEligibleActivities: number;
  membersByLevel: Array<{
    level: number;
    label: string;
    memberCount: number;
    eligibleActivityCount: number;
    eligibleActivityVolume: string;
  }>;
}

interface Capabilities {
  canViewCompleteHierarchy: boolean;
  canExportHierarchy: boolean;
  canViewFinancialDetails: boolean;
  canViewCommissions: boolean;
  canManageEligibility: boolean;
  canManageHierarchyStructure: boolean;
  isRestrictedSupportView: boolean;
  isReadOnly: boolean;
}

interface UserHierarchyDetail {
  profile: {
    userId: string;
    memberId: string;
    fullName: string;
    email: string;
    phoneNumber: string | null;
    countryCode: string;
    referralCode: string | null;
    registeredAt: string;
    kycStatus: string;
    jurisdictionStatus: string;
    emailVerified: boolean;
    accountStatus: string;
  };
  sponsor: {
    userId: string;
    memberId: string | null;
    fullName: string | null;
    email: string | null;
    referralCode: string | null;
  } | null;
  ancestorPath: Array<{ userId: string; memberId: string; fullName: string; depth: number }>;
  matchingProgress: {
    policyMode: string;
    totalDirectReferrals: number;
    eligibleDirectReferralCount: number;
    totalDownlineMembers: number;
    eligibleDownlineActivityCount: number;
    matchingRequirement: number;
    additionalReferralsRequired: number;
    matchingQualificationStatus: string;
    manualStatusOverride: string | null;
    manualOverrideReason: string | null;
    approvedRewardAmount: string;
    pendingRewardAmount: string;
    unqualifiedRewardAmount: string;
  };
  walletSummary: {
    availableBalance: string;
    investedBalance: string;
    roiBalance: string;
    referralBalance: string;
  } | null;
  directReferrals: HierarchyNode[];
  levelBreakdown: Array<{
    level: number;
    label: string;
    memberCount: number;
    verifiedCount: number;
    eligibleActivityCount: number;
    matchingRequirement: number;
    matchingStatus: string;
    approvedRewardsTotal: string | null;
    pendingRewardsTotal: string | null;
  }>;
  qualificationHistory: Array<{
    id: string;
    trigger_event: string;
    policy_mode: string;
    eligible_downline_activity_count: number;
    eligible_direct_referral_count: number;
    matching_requirement: number;
    qualification_status: string;
    created_at: string;
  }>;
  rewardHistory: Array<{
    id: string;
    level: number;
    activity_reference_id: string;
    activity_type: string;
    funding_source_reference: string;
    reward_amount: string;
    matching_status: string;
    status: string;
    created_at: string;
  }>;
  investmentHistory: Array<{
    id: string;
    product_name: string;
    principal_amount: string;
    approved_rate_percent: string;
    total_distributions_paid: string;
    status: string;
    started_at: string;
  }>;
  transactionHistory: Array<{
    id: string;
    reference_id: string;
    transaction_type: string;
    amount: string;
    status: string;
    description: string;
    created_at: string;
  }>;
  auditHistory: Array<{
    id: string;
    action_type: string;
    actor_role: string | null;
    actor_email: string | null;
    created_at: string;
  }>;
  permissions: {
    canViewFinancialDetails: boolean;
    canViewCommissions: boolean;
    canViewAuditLogs: boolean;
    canManageEligibility: boolean;
    canManageHierarchyStructure: boolean;
    isRestrictedSupportView: boolean;
  };
}

interface DownlineMember extends HierarchyNode {
  relativeDepth: number;
  directBranchUserId: string | null;
}

interface ChildBranchState {
  expanded: boolean;
  loading: boolean;
  nodes: HierarchyNode[];
  page: number;
  hasMore: boolean;
  total: number;
}

export default function AdminCompleteHierarchyPage() {
  const [nodes, setNodes] = useState<HierarchyNode[]>([]);
  const [analytics, setAnalytics] = useState<HierarchyAnalytics | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [mode, setMode] = useState<string>("roots");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Lazy-expanded children map keyed by parent userId
  const [childrenMap, setChildrenMap] = useState<Record<string, ChildBranchState>>({});

  // Search & 7 Filters
  const [search, setSearch] = useState("");
  const [registeredFrom, setRegisteredFrom] = useState("");
  const [registeredTo, setRegisteredTo] = useState("");
  const [accountStatus, setAccountStatus] = useState("");
  const [kycStatus, setKycStatus] = useState("");
  const [commissionLevel, setCommissionLevel] = useState("");
  const [matchingStatus, setMatchingStatus] = useState("");
  const [hasEligibleActivity, setHasEligibleActivity] = useState("");
  const [country, setCountry] = useState("");
  const [showFilters, setShowFilters] = useState(true);

  // Selected Individual User Inspection Drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserHierarchyDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<
    "overview" | "directs" | "levels" | "rewards" | "financial" | "audit"
  >("overview");
  const [overrideReason, setOverrideReason] = useState("");
  const [sponsorSearch, setSponsorSearch] = useState("");
  const [sponsorResults, setSponsorResults] = useState<HierarchyNode[]>([]);
  const [sponsorSearching, setSponsorSearching] = useState(false);
  const [selectedNewSponsor, setSelectedNewSponsor] = useState<HierarchyNode | null>(null);
  const [sponsorChangeReason, setSponsorChangeReason] = useState("");
  const [sponsorChanging, setSponsorChanging] = useState(false);
  const [sponsorNotice, setSponsorNotice] = useState<string | null>(null);
  const [sponsorError, setSponsorError] = useState<string | null>(null);

  // VIEW COMPLETE DOWNLINE Subtree Explorer State
  const [downlineRoot, setDownlineRoot] = useState<{
    userId: string;
    memberId: string;
    fullName: string;
  } | null>(null);
  const [downlineMembers, setDownlineMembers] = useState<DownlineMember[]>([]);
  const [downlineLoading, setDownlineLoading] = useState(false);
  const [downlinePage, setDownlinePage] = useState(1);
  const [downlineTotal, setDownlineTotal] = useState(0);
  const [downlineHasMore, setDownlineHasMore] = useState(false);
  const [downlineDepthFilter, setDownlineDepthFilter] = useState("all");

  const buildFilterQuery = useCallback(
    (overrides?: { page?: number; includeAnalytics?: boolean }) => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (registeredFrom) qs.set("registeredFrom", registeredFrom);
      if (registeredTo) qs.set("registeredTo", registeredTo);
      if (accountStatus) qs.set("accountStatus", accountStatus);
      if (kycStatus) qs.set("kycStatus", kycStatus);
      if (commissionLevel) qs.set("commissionLevel", commissionLevel);
      if (matchingStatus) qs.set("matchingStatus", matchingStatus);
      if (hasEligibleActivity) qs.set("hasEligibleActivity", hasEligibleActivity);
      if (country.trim()) qs.set("country", country.trim().toUpperCase());
      qs.set("page", String(overrides?.page ?? page));
      qs.set("limit", "25");
      if (overrides?.includeAnalytics) qs.set("includeAnalytics", "true");
      return qs.toString();
    },
    [
      search,
      registeredFrom,
      registeredTo,
      accountStatus,
      kycStatus,
      commissionLevel,
      matchingStatus,
      hasEligibleActivity,
      country,
      page,
    ]
  );

  const loadHierarchy = useCallback(
    async (targetPage = 1, includeAnalytics = true) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/admin/referrals/hierarchy?${buildFilterQuery({
            page: targetPage,
            includeAnalytics,
          })}`
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to load referral hierarchy.");
          return;
        }
        setNodes(data.nodes ?? []);
        setMode(data.mode ?? "roots");
        setPage(data.pagination?.page ?? targetPage);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
        if (data.analytics !== undefined) setAnalytics(data.analytics);
        if (data.capabilities) setCapabilities(data.capabilities);
        if (data.notice) setNotice(data.notice);
        else setNotice(null);
      } catch {
        setError("Network error while loading hierarchy.");
      } finally {
        setLoading(false);
      }
    },
    [buildFilterQuery]
  );

  useEffect(() => {
    let active = true;
    const url = `/api/admin/referrals/hierarchy?${buildFilterQuery({
      page: 1,
      includeAnalytics: true,
    })}`;
    fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data.error || "Failed to load referral hierarchy.");
          setLoading(false);
          return;
        }
        setNodes(data.nodes ?? []);
        setMode(data.mode ?? "roots");
        setPage(data.pagination?.page ?? 1);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
        if (data.analytics !== undefined) setAnalytics(data.analytics);
        if (data.capabilities) setCapabilities(data.capabilities);
        if (data.notice) setNotice(data.notice);
        else setNotice(null);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while loading hierarchy.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildFilterQuery]);

  async function toggleExpandNode(parentUserId: string) {
    const existing = childrenMap[parentUserId];
    if (existing && existing.nodes.length > 0) {
      setChildrenMap((prev) => ({
        ...prev,
        [parentUserId]: { ...existing, expanded: !existing.expanded },
      }));
      return;
    }

    setChildrenMap((prev) => ({
      ...prev,
      [parentUserId]: {
        expanded: true,
        loading: true,
        nodes: [],
        page: 1,
        hasMore: false,
        total: 0,
      },
    }));

    try {
      const res = await fetch(
        `/api/admin/referrals/hierarchy?parentUserId=${parentUserId}&page=1&limit=25`
      );
      const data = await res.json();
      if (res.ok) {
        setChildrenMap((prev) => ({
          ...prev,
          [parentUserId]: {
            expanded: true,
            loading: false,
            nodes: data.nodes ?? [],
            page: 1,
            hasMore: Boolean(data.pagination?.hasMore),
            total: data.pagination?.total ?? 0,
          },
        }));
      }
    } catch {
      setChildrenMap((prev) => ({
        ...prev,
        [parentUserId]: {
          expanded: false,
          loading: false,
          nodes: [],
          page: 1,
          hasMore: false,
          total: 0,
        },
      }));
    }
  }

  async function loadMoreChildren(parentUserId: string) {
    const existing = childrenMap[parentUserId];
    if (!existing || existing.loading || !existing.hasMore) return;
    const nextPage = existing.page + 1;

    setChildrenMap((prev) => ({
      ...prev,
      [parentUserId]: { ...existing, loading: true },
    }));

    const res = await fetch(
      `/api/admin/referrals/hierarchy?parentUserId=${parentUserId}&page=${nextPage}&limit=25`
    );
    const data = await res.json();
    if (res.ok) {
      setChildrenMap((prev) => ({
        ...prev,
        [parentUserId]: {
          expanded: true,
          loading: false,
          nodes: [...existing.nodes, ...(data.nodes ?? [])],
          page: nextPage,
          hasMore: Boolean(data.pagination?.hasMore),
          total: data.pagination?.total ?? existing.total,
        },
      }));
    }
  }

  async function openUserDetail(userId: string) {
    setSelectedUserId(userId);
    setDetailTab("overview");
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/admin/referrals/hierarchy/${userId}`);
      const data = await res.json();
      if (res.ok) {
        setDetail(data);
      } else {
        setError(data.error || "Unable to inspect user hierarchy details.");
      }
    } finally {
      setDetailLoading(false);
    }
  }

  async function loadCompleteDownline(
    user: { userId: string; memberId: string; fullName: string },
    targetPage = 1,
    depth = "all",
    append = false
  ) {
    setDownlineRoot(user);
    setDownlineDepthFilter(depth);
    setDownlineLoading(true);
    try {
      const qs = new URLSearchParams({
        view: "downline",
        page: String(targetPage),
        limit: "50",
        depth,
      });
      const res = await fetch(`/api/admin/referrals/hierarchy/${user.userId}?${qs.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setDownlineMembers((prev) =>
          append ? [...prev, ...(data.members ?? [])] : (data.members ?? [])
        );
        setDownlinePage(data.pagination?.page ?? targetPage);
        setDownlineTotal(data.pagination?.total ?? 0);
        setDownlineHasMore(Boolean(data.pagination?.hasMore));
      } else {
        setError(data.error || "Failed to load complete downline.");
      }
    } finally {
      setDownlineLoading(false);
    }
  }

  async function searchSponsors(query: string) {
    const trimmed = query.trim();
    if (!trimmed) {
      setSponsorResults([]);
      return;
    }
    setSponsorSearching(true);
    try {
      const res = await fetch(
        `/api/admin/referrals/hierarchy?search=${encodeURIComponent(trimmed)}&page=1&limit=8`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.nodes)) {
        setSponsorResults(
          data.nodes.filter((n: HierarchyNode) => n.userId !== detail?.profile.userId)
        );
      } else {
        setSponsorResults([]);
      }
    } catch {
      setSponsorResults([]);
    } finally {
      setSponsorSearching(false);
    }
  }

  async function submitSponsorChange(
    targetUserId: string,
    newSponsorUserId: string | null,
    newSponsorLabel: string
  ) {
    const targetName = detail?.profile.fullName || targetUserId;
    const confirmed = window.confirm(
      `Move ${targetName} (${detail?.profile.memberId ?? ""}) under ${newSponsorLabel}? This will update the referral hierarchy and recalculate counts.`
    );
    if (!confirmed) return;

    setError(null);
    setSponsorNotice(null);
    setSponsorError(null);
    setSponsorChanging(true);
    try {
      const reason =
        sponsorChangeReason.trim().length >= 5
          ? sponsorChangeReason.trim()
          : `Sponsor reassigned to ${newSponsorLabel} by Super Admin`;
      const res = await fetch("/api/admin/referrals/hierarchy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_sponsor",
          targetUserId,
          newSponsorUserId,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to change sponsor.";
        setSponsorError(msg);
        setError(msg);
        return;
      }
      setSponsorSearch("");
      setSponsorResults([]);
      setSelectedNewSponsor(null);
      setSponsorChangeReason("");
      setSponsorNotice(`Moved ${targetName} under ${newSponsorLabel}.`);
      setChildrenMap({});
      await openUserDetail(targetUserId);
      await loadHierarchy(page, true);
    } catch {
      const msg = "Network error while changing sponsor.";
      setSponsorError(msg);
      setError(msg);
    } finally {
      setSponsorChanging(false);
    }
  }

  async function applyMatchingOverride(
    targetUserId: string,
    override: "Under Review" | "Suspended" | null
  ) {
    setError(null);
    const res = await fetch("/api/admin/referrals/hierarchy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set_matching_override",
        targetUserId,
        override,
        reason: overrideReason.trim() || `Compliance update: ${override ?? "Cleared override"}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update matching status override.");
      return;
    }
    setOverrideReason("");
    await openUserDetail(targetUserId);
    await loadHierarchy(page, true);
  }

  function resetFilters() {
    setSearch("");
    setRegisteredFrom("");
    setRegisteredTo("");
    setAccountStatus("");
    setKycStatus("");
    setCommissionLevel("");
    setMatchingStatus("");
    setHasEligibleActivity("");
    setCountry("");
    setChildrenMap({});
  }

  function exportUrl(format: "csv" | "xlsx") {
    const qs = new URLSearchParams(buildFilterQuery({ page: 1, includeAnalytics: false }));
    qs.set("format", format);
    return `/api/admin/referrals/hierarchy/export?${qs.toString()}`;
  }

  function renderTreeNode(node: HierarchyNode, visualDepth = 0) {
    const branch = childrenMap[node.userId];
    const isExpanded = Boolean(branch?.expanded);

    return (
      <div key={node.userId} className="select-none">
        <div
          className={`group flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
            selectedUserId === node.userId
              ? "border-royal bg-gold-soft/70 dark:border-gold dark:bg-navy-800"
              : "border-slate-200/90 bg-white hover:border-royal/35 hover:bg-subtle/60 dark:border-hairline dark:bg-surface dark:hover:bg-subtle/60"
          }`}
          style={{ marginLeft: `${Math.min(visualDepth, 8) * 20}px` }}
        >
          {/* Left: Tree Connector + Expand Toggle + Identity */}
          <div className="flex min-w-0 items-start gap-2">
            {visualDepth > 0 && (
              <span className="mt-1 font-mono-tabular text-xs text-slate-400">├──</span>
            )}
            <button
              type="button"
              onClick={() => node.hasChildren && void toggleExpandNode(node.userId)}
              disabled={!node.hasChildren}
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs transition-colors ${
                node.hasChildren
                  ? "cursor-pointer border-royal/25 bg-gold-soft/80 text-on-gold hover:bg-gold-light dark:border-gold/30 dark:bg-gold/15 dark:text-gold-light"
                  : "cursor-default border-transparent text-slate-300 dark:text-slate-700"
              }`}
              aria-label={isExpanded ? "Collapse branch" : "Expand branch"}
            >
              {branch?.loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : node.hasChildren ? (
                isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
              )}
            </button>

            <div className="min-w-0 space-y-1">
              {/* Ancestor Path Breadcrumb when Searching */}
              {node.ancestorPath && node.ancestorPath.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted">
                  <span className="font-semibold uppercase text-royal dark:text-gold">Path:</span>
                  {node.ancestorPath.map((anc) => (
                    <span key={anc.userId} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void openUserDetail(anc.userId)}
                        className="cursor-pointer font-mono-tabular hover:text-royal dark:hover:text-gold hover:underline"
                      >
                        {anc.memberId} ({anc.fullName})
                      </button>
                      <span>→</span>
                    </span>
                  ))}
                  <span className="font-mono-tabular font-bold text-heading">{node.memberId}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={node.networkDepth === 0 ? "violet" : "outline"}
                  className="font-mono-tabular text-[10px]"
                >
                  {node.networkDepth === 0 ? "ROOT" : `L${node.networkDepth}`}
                </Badge>
                <button
                  type="button"
                  onClick={() => void openUserDetail(node.userId)}
                  className="cursor-pointer text-left text-sm font-bold text-heading hover:text-royal hover:underline dark:hover:text-gold"
                >
                  {node.fullName}
                </button>
                <span className="font-mono-tabular rounded border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  {node.memberId}
                </span>
                <span className="text-xs text-muted">{node.email}</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                <span>
                  Sponsor:{" "}
                  <strong className="font-mono-tabular text-body">
                    {node.sponsorMemberId ?? "ROOT"}
                  </strong>
                </span>
                <span>
                  Joined: <strong className="text-body">{formatUtcDate(node.registeredAt)}</strong>
                </span>
                <span>
                  Country: <strong className="text-body">{node.countryCode}</strong>
                </span>
                {node.referralCode && (
                  <span>
                    Code: <strong className="font-mono-tabular text-body">{node.referralCode}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: 13-Point Telemetry Pills & Inspect Button */}
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] dark:border-hairline dark:bg-subtle">
              <span>
                Direct: <strong className="font-mono-tabular text-heading">{node.directReferralCount}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Downline: <strong className="font-mono-tabular text-heading">{node.totalDownlineCount}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Activity: <strong className="font-mono-tabular text-royal dark:text-gold">{node.eligibleActivityCount}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Match:{" "}
                <strong className="font-mono-tabular text-heading">
                  {node.eligibleDirectReferralCount}/{node.matchingRequirement}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Approved:{" "}
                <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {node.approvedRewardsTotal === "Restricted"
                    ? "Restricted"
                    : `${node.approvedRewardsTotal} USDT`}
                </strong>
              </span>
            </div>

            <StatusBadge status={node.matchingQualificationStatus} />
            <StatusBadge status={node.kycStatus} />
            <StatusBadge status={node.accountStatus} />

            <Button
              size="sm"
              variant="outline"
              className="h-7 border-hairline text-[11px] text-royal hover:bg-subtle dark:border-gold/30 dark:text-gold"
              onClick={() => void openUserDetail(node.userId)}
            >
              Inspect
            </Button>
          </div>
        </div>

        {/* Lazy-Loaded Children Subtree */}
        {isExpanded && branch && (
          <div className="mt-1.5 space-y-1.5 border-l-2 border-royal/25 pl-2 dark:border-gold/30">
            {branch.nodes.map((child) => renderTreeNode(child, visualDepth + 1))}
            {branch.hasMore && (
              <div style={{ marginLeft: `${Math.min(visualDepth + 1, 8) * 20}px` }}>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  disabled={branch.loading}
                  onClick={() => void loadMoreChildren(node.userId)}
                >
                  {branch.loading ? "Loading more..." : `Load more children (${branch.nodes.length}/${branch.total})`}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-royal/20 bg-gold-soft px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-on-gold dark:border-gold/25 dark:bg-gold/12 dark:text-gold-light">
            <FolderTree className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Referral Management → Complete Hierarchy
          </div>
          <h1 className="font-display mt-2 text-2xl font-bold text-heading sm:text-3xl">
            Complete Platform Referral Hierarchy
          </h1>
          <p className="text-sm text-muted">
            Dynamic, database-driven multi-generation network explorer with lazy subtree loading,
            matching qualification telemetry, and immutable access auditing.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/referrals/commissions">
              <Coins className="h-4 w-4" /> Commission Management
            </Link>
          </Button>
          {capabilities?.canExportHierarchy && (
            <>
              <Button size="sm" variant="outline" asChild>
                <a href={exportUrl("csv")}>
                  <Download className="h-4 w-4" /> Export CSV
                </a>
              </Button>
              <Button
                size="sm"
                className="bg-ink text-gold-light hover:bg-ink-2 dark:bg-gold dark:text-on-gold dark:hover:bg-gold-bright"
                asChild
              >
                <a href={exportUrl("xlsx")}>
                  <Download className="h-4 w-4" /> Export Excel
                </a>
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert variant="info">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {/* Hierarchy Analytics Dashboard */}
      {analytics && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {[
              { label: "Root Users", val: analytics.totalRootUsers, cls: "text-royal dark:text-gold" },
              { label: "Total Network", val: analytics.totalNetworkMembers, cls: "text-heading" },
              { label: "Direct Referrals", val: analytics.totalDirectReferrals, cls: "text-emerald-700 dark:text-emerald-400" },
              { label: "Qualified", val: analytics.qualifiedUsers, cls: "text-emerald-700 dark:text-emerald-400" },
              { label: "Partially Qualified", val: analytics.partiallyQualifiedUsers, cls: "text-amber-700 dark:text-amber-300" },
              { label: "Unqualified", val: analytics.unqualifiedUsers, cls: "text-slate-700 dark:text-slate-300" },
              { label: "Suspended", val: analytics.suspendedUsers, cls: "text-red-700 dark:text-red-400" },
            ].map((kpi) => (
              <Card key={kpi.label} className="bg-white dark:bg-surface">
                <CardHeader className="pb-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {kpi.label}
                  </span>
                </CardHeader>
                <CardContent>
                  <p className={`font-mono-tabular text-2xl font-bold ${kpi.cls}`}>{kpi.val}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Members & Eligible Activity by Level Strip */}
          <Card className="bg-white dark:bg-surface">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-heading">
                Network Depth &amp; Eligible Activity Distribution (Levels 1–7 &amp; 8+)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                {analytics.membersByLevel.map((lvl) => (
                  <div
                    key={lvl.level}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center dark:border-hairline dark:bg-subtle/60"
                  >
                    <p className="text-[11px] font-bold text-royal dark:text-gold">
                      {lvl.label}
                    </p>
                    <p className="font-mono-tabular mt-1 text-lg font-bold text-heading">
                      {lvl.memberCount}
                    </p>
                    <p className="text-[10px] text-muted">members</p>
                    {lvl.level <= 7 && (
                      <p className="mt-1 border-t border-hairline pt-1 font-mono-tabular text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {lvl.eligibleActivityCount} elig. act
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Search & 7-Filter Toolbar */}
      <Card className="border-hairline bg-surface">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="h-4 w-4 text-royal dark:text-gold" />
              Search &amp; Server-Side Hierarchy Filters
            </CardTitle>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowFilters((v) => !v)}
              >
                <Filter className="h-3.5 w-3.5" />
                {showFilters ? "Hide Filters" : "Show Filters"}
              </Button>
              <Button size="sm" variant="outline" onClick={resetFilters}>
                Reset
              </Button>
              <Button
                size="sm"
                className="bg-ink text-gold-light hover:bg-ink-2 dark:bg-gold dark:text-on-gold dark:hover:bg-gold-bright"
                onClick={() => void loadHierarchy(1, true)}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Apply
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void loadHierarchy(1, false);
              }}
              placeholder="Search by User ID / Member ID, Name, Email, Referral Code, or Sponsor ID..."
              className="flex-1"
            />
            <Button
              type="button"
              onClick={() => void loadHierarchy(1, false)}
              className="bg-ink text-gold-light hover:bg-ink-2 dark:bg-gold dark:text-on-gold dark:hover:bg-gold-bright"
            >
              <Search className="h-4 w-4" /> Search Network
            </Button>
          </div>

          {showFilters && (
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-8">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Reg. From</label>
                <Input
                  type="date"
                  value={registeredFrom}
                  onChange={(e) => setRegisteredFrom(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Reg. To</label>
                <Input
                  type="date"
                  value={registeredTo}
                  onChange={(e) => setRegisteredTo(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Account Status</label>
                <Select value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="suspended">Suspended</option>
                  <option value="locked">Locked</option>
                  <option value="closed">Closed</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">KYC Status</label>
                <Select value={kycStatus} onChange={(e) => setKycStatus(e.target.value)}>
                  <option value="">All KYC</option>
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                  <option value="under_review">Under Review</option>
                  <option value="unverified">Unverified</option>
                  <option value="rejected">Rejected</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Commission Level</label>
                <Select value={commissionLevel} onChange={(e) => setCommissionLevel(e.target.value)}>
                  <option value="">All Levels</option>
                  <option value="1">Level 1</option>
                  <option value="2">Level 2</option>
                  <option value="3">Level 3</option>
                  <option value="4">Level 4</option>
                  <option value="5">Level 5</option>
                  <option value="6">Level 6</option>
                  <option value="7">Level 7</option>
                  <option value="8+">Level 8+ (Deeper)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Matching Status</label>
                <Select value={matchingStatus} onChange={(e) => setMatchingStatus(e.target.value)}>
                  <option value="">All Matching</option>
                  <option value="Qualified">Qualified</option>
                  <option value="Partially Qualified">Partially Qualified</option>
                  <option value="Not Qualified">Not Qualified</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Suspended">Suspended</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Eligible Activity</label>
                <Select
                  value={hasEligibleActivity}
                  onChange={(e) => setHasEligibleActivity(e.target.value)}
                >
                  <option value="">All</option>
                  <option value="yes">Has Eligible Activity</option>
                  <option value="no">No Eligible Activity</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">Country (ISO)</label>
                <Input
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  placeholder="e.g. US, IN, GB"
                  maxLength={2}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Interactive Lazy-Loaded Hierarchy Tree */}
      <Card className="bg-white dark:bg-surface">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-heading">
              <GitBranch className="h-5 w-5 text-royal dark:text-gold" />
              {mode === "search_results"
                ? `Filtered Hierarchy Results (${total} users)`
                : `Platform Root Hierarchy Tree (${total} root users)`}
            </CardTitle>
            <CardDescription>
              Click any chevron to lazy-load downline generations on demand, or click a user to
              inspect full profile, matching qualification, and complete downline.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>
              Page {page} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1 || loading}
              onClick={() => void loadHierarchy(page - 1, false)}
            >
              Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages || loading}
              onClick={() => void loadHierarchy(page + 1, false)}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading hierarchy nodes...
            </div>
          ) : nodes.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              No users match the current hierarchy search or filters.
            </p>
          ) : (
            <div className="space-y-2 overflow-x-auto pb-2">
              {nodes.map((node) => renderTreeNode(node, 0))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* COMPLETE DOWNLINE SUBTREE EXPLORER (Triggered by VIEW COMPLETE DOWNLINE) */}
      {downlineRoot && (
        <Card className="border-hairline bg-surface">
          <div className="h-1.5 w-full bg-gradient-to-r from-royal via-gold-deep to-gold" />
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-heading">
                <Users className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                Complete Downline Subtree — {downlineRoot.fullName} ({downlineRoot.memberId})
              </CardTitle>
              <CardDescription>
                Showing {downlineMembers.length} of {downlineTotal} total downline members across all generations.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={downlineDepthFilter}
                onChange={(e) =>
                  void loadCompleteDownline(downlineRoot, 1, e.target.value, false)
                }
                className="w-40"
              >
                <option value="all">All Generations</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => (
                  <option key={d} value={String(d)}>
                    Relative Level {d}
                  </option>
                ))}
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDownlineRoot(null);
                  setDownlineMembers([]);
                }}
              >
                <X className="h-4 w-4" /> Close Subtree
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {downlineLoading && downlineMembers.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading complete downline...
              </div>
            ) : downlineMembers.length === 0 ? (
              <p className="text-sm text-muted">No downline members found for this filter.</p>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Gen</TableHead>
                      <TableHead>User ID &amp; Name</TableHead>
                      <TableHead>Sponsor</TableHead>
                      <TableHead>Direct / Downline</TableHead>
                      <TableHead>Activity</TableHead>
                      <TableHead>Matching</TableHead>
                      <TableHead>Approved Rewards</TableHead>
                      <TableHead>KYC / Status</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {downlineMembers.map((m) => (
                      <TableRow key={m.userId}>
                        <TableCell>
                          <Badge variant="outline" className="font-mono-tabular text-[11px]">
                            L{m.relativeDepth}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-semibold text-heading">{m.fullName}</p>
                          <p className="font-mono-tabular text-[11px] text-muted">
                            {m.memberId} · {m.email}
                          </p>
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs text-muted">
                          {m.sponsorMemberId ?? "ROOT"}
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs">
                          {m.directReferralCount} / {m.totalDownlineCount}
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs font-semibold text-royal dark:text-gold">
                          {m.eligibleActivityCount}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={m.matchingQualificationStatus} />
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {m.approvedRewardsTotal} USDT
                        </TableCell>
                        <TableCell className="space-x-1">
                          <StatusBadge status={m.kycStatus} />
                          <StatusBadge status={m.accountStatus} />
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => void openUserDetail(m.userId)}
                          >
                            Inspect
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {downlineHasMore && (
                  <div className="flex justify-center pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={downlineLoading}
                      onClick={() =>
                        void loadCompleteDownline(
                          downlineRoot,
                          downlinePage + 1,
                          downlineDepthFilter,
                          true
                        )
                      }
                    >
                      {downlineLoading
                        ? "Loading..."
                        : `Load More Downline (${downlineMembers.length}/${downlineTotal})`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* INDIVIDUAL USER HIERARCHY DETAILS DRAWER / PANEL */}
      {selectedUserId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-3xl flex-col overflow-y-auto border-l border-hairline bg-white p-6 shadow-2xl dark:border-hairline dark:bg-surface">
            <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-royal dark:text-gold">
                  Individual User Hierarchy Inspection
                </p>
                <h2 className="font-display mt-1 text-xl font-bold text-heading">
                  {detail ? `${detail.profile.fullName} (${detail.profile.memberId})` : "Loading user profile..."}
                </h2>
                {detail && (
                  <p className="font-mono-tabular text-xs text-muted">
                    UUID: {detail.profile.userId}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUserId(null);
                  setDetail(null);
                }}
                className="cursor-pointer rounded-lg border border-hairline p-1.5 text-muted hover:bg-subtle hover:text-heading"
                aria-label="Close details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading user hierarchy details...
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {/* Action Banner + VIEW COMPLETE DOWNLINE */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-gradient-to-r from-gold-soft via-surface to-canvas p-4 dark:border-gold/25 dark:from-navy-800 dark:via-surface dark:to-navy-900">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.matchingProgress.matchingQualificationStatus} />
                    <StatusBadge status={detail.profile.kycStatus} />
                    <StatusBadge status={detail.profile.accountStatus} />
                  </div>
                  {capabilities?.canViewCompleteHierarchy && (
                    <Button
                      size="sm"
                      className="bg-ink font-semibold text-gold-light hover:bg-ink-2 dark:bg-gold dark:text-on-gold dark:hover:bg-gold-bright"
                      onClick={() => {
                        void loadCompleteDownline(
                          {
                            userId: detail.profile.userId,
                            memberId: detail.profile.memberId,
                            fullName: detail.profile.fullName,
                          },
                          1,
                          "all",
                          false
                        );
                        setSelectedUserId(null);
                      }}
                    >
                      <FolderTree className="h-4 w-4" /> VIEW COMPLETE DOWNLINE (
                      {detail.matchingProgress.totalDownlineMembers})
                    </Button>
                  )}
                </div>

                {/* Inspection Tabs */}
                <div className="flex flex-wrap gap-1.5 border-b border-hairline pb-3">
                  {[
                    { id: "overview" as const, label: "Profile & Matching" },
                    { id: "directs" as const, label: `Directs (${detail.directReferrals.length})` },
                    { id: "levels" as const, label: "Level Breakdown" },
                    ...(detail.permissions.canViewCommissions
                      ? [{ id: "rewards" as const, label: `Rewards (${detail.rewardHistory.length})` }]
                      : []),
                    ...(detail.permissions.canViewFinancialDetails
                      ? [{ id: "financial" as const, label: "Investments & Ledger" }]
                      : []),
                    ...(detail.permissions.canViewAuditLogs
                      ? [{ id: "audit" as const, label: "Audit Trail" }]
                      : []),
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        detailTab === t.id
                          ? "bg-ink text-gold-light dark:bg-gold dark:text-on-gold"
                          : "bg-subtle text-body hover:text-heading"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* DETAIL TAB: OVERVIEW */}
                {detailTab === "overview" && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-hairline bg-subtle/50 p-3.5 text-xs space-y-1.5">
                        <p className="flex items-center gap-1.5 font-bold text-heading">
                          <User className="h-3.5 w-3.5 text-royal dark:text-gold" /> Personal Information
                        </p>
                        <p>Name: <strong>{detail.profile.fullName}</strong></p>
                        <p>Email: <strong className="font-mono-tabular">{detail.profile.email}</strong></p>
                        {detail.profile.phoneNumber && (
                          <p>Phone: <strong className="font-mono-tabular">{detail.profile.phoneNumber}</strong></p>
                        )}
                        <p>Country: <strong>{detail.profile.countryCode}</strong></p>
                        <p>Registered: <strong>{formatUtcDate(detail.profile.registeredAt)}</strong></p>
                      </div>

                      <div className="rounded-xl border border-hairline bg-subtle/50 p-3.5 text-xs space-y-1.5">
                        <p className="flex items-center gap-1.5 font-bold text-heading">
                          <GitBranch className="h-3.5 w-3.5 text-amber-600" /> Hierarchy &amp; Sponsor
                        </p>
                        <p>User ID: <strong className="font-mono-tabular">{detail.profile.memberId}</strong></p>
                        <p>Referral Code: <strong className="font-mono-tabular">{detail.profile.referralCode ?? "—"}</strong></p>
                        <p>
                          Sponsor:{" "}
                          {detail.sponsor ? (
                            <button
                              type="button"
                              onClick={() => void openUserDetail(detail.sponsor!.userId)}
                              className="cursor-pointer font-mono-tabular font-bold text-royal hover:underline dark:text-gold"
                            >
                              {detail.sponsor.memberId} ({detail.sponsor.fullName})
                            </button>
                          ) : (
                            <strong>ROOT USER</strong>
                          )}
                        </p>
                        <p>Direct Referrals: <strong className="font-mono-tabular">{detail.matchingProgress.totalDirectReferrals}</strong></p>
                        <p>Total Downline: <strong className="font-mono-tabular">{detail.matchingProgress.totalDownlineMembers}</strong></p>
                      </div>
                    </div>

                    {/* Matching Progress Summary */}
                    <div className="rounded-xl border border-royal/20 bg-gold-soft/55 p-4 space-y-3 dark:border-gold/25 dark:bg-navy-800">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase tracking-wider text-royal dark:text-gold">
                          Matching Qualification ({detail.matchingProgress.policyMode})
                        </p>
                        <StatusBadge status={detail.matchingProgress.matchingQualificationStatus} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div>
                          <span className="text-muted">Downline Activity</span>
                          <p className="font-mono-tabular text-base font-bold text-heading">
                            {detail.matchingProgress.eligibleDownlineActivityCount}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted">Required Directs</span>
                          <p className="font-mono-tabular text-base font-bold text-heading">
                            {detail.matchingProgress.matchingRequirement}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted">Eligible Directs</span>
                          <p className="font-mono-tabular text-base font-bold text-royal dark:text-gold">
                            {detail.matchingProgress.eligibleDirectReferralCount}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted">Additional Needed</span>
                          <p className="font-mono-tabular text-base font-bold text-amber-700 dark:text-amber-300">
                            {detail.matchingProgress.additionalReferralsRequired}
                          </p>
                        </div>
                      </div>

                      {detail.permissions.canManageEligibility && (
                        <div className="border-t border-hairline pt-3 space-y-2">
                          <p className="text-[11px] font-semibold text-muted">
                            Compliance / Super Admin Qualification Override
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Input
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                              placeholder="Reason for status override..."
                              className="h-8 flex-1 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-[11px]"
                              onClick={() =>
                                void applyMatchingOverride(detail.profile.userId, "Under Review")
                              }
                            >
                              <ShieldAlert className="h-3.5 w-3.5" /> Under Review
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-8 text-[11px]"
                              onClick={() =>
                                void applyMatchingOverride(detail.profile.userId, "Suspended")
                              }
                            >
                              Suspend
                            </Button>
                            {detail.matchingProgress.manualStatusOverride && (
                              <Button
                                size="sm"
                                variant="success"
                                className="h-8 text-[11px]"
                                onClick={() =>
                                  void applyMatchingOverride(detail.profile.userId, null)
                                }
                              >
                                <ShieldCheck className="h-3.5 w-3.5" /> Clear Override
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                      {detail.permissions.canManageHierarchyStructure && (
                        <div className="border-t border-hairline pt-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-muted">
                              Super Admin: Change Sponsor (Move in Hierarchy)
                            </p>
                            <span className="text-[10px] text-muted">
                              Current:{" "}
                              <strong className="text-heading">
                                {detail.sponsor?.fullName
                                  ? `${detail.sponsor.fullName} (${detail.sponsor.memberId ?? ""})`
                                  : "ROOT"}
                              </strong>
                            </span>
                          </div>

                          {sponsorNotice && (
                            <p className="rounded-md bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              {sponsorNotice}
                            </p>
                          )}

                          {sponsorError && (
                            <p className="rounded-md bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                              {sponsorError}
                            </p>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <Input
                              value={sponsorSearch}
                              onChange={(e) => {
                                setSponsorSearch(e.target.value);
                                setSelectedNewSponsor(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void searchSponsors(sponsorSearch);
                                }
                              }}
                              placeholder="Search new leader by name, email, or SV-ID..."
                              className="h-8 flex-1 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-[11px]"
                              disabled={sponsorSearching || !sponsorSearch.trim()}
                              onClick={() => void searchSponsors(sponsorSearch)}
                            >
                              {sponsorSearching ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Search className="h-3.5 w-3.5" />
                              )}
                              Find Leader
                            </Button>
                            {detail.sponsor?.userId && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-[11px]"
                                disabled={sponsorChanging}
                                onClick={() =>
                                  void submitSponsorChange(detail.profile.userId, null, "ROOT")
                                }
                              >
                                Move to ROOT
                              </Button>
                            )}
                          </div>

                          {sponsorResults.length > 0 && (
                            <div className="max-h-40 overflow-y-auto rounded-lg border border-hairline bg-surface-muted/40 divide-y divide-hairline">
                              {sponsorResults.map((candidate) => {
                                const isSelected = selectedNewSponsor?.userId === candidate.userId;
                                const isCurrent =
                                  detail.sponsor?.userId === candidate.userId;
                                return (
                                  <button
                                    key={candidate.userId}
                                    type="button"
                                    disabled={isCurrent}
                                    onClick={() => setSelectedNewSponsor(candidate)}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition ${
                                      isSelected
                                        ? "bg-royal/10 text-royal dark:bg-gold/15 dark:text-gold font-semibold"
                                        : isCurrent
                                          ? "opacity-50 cursor-not-allowed"
                                          : "hover:bg-surface-muted"
                                    }`}
                                  >
                                    <span className="truncate">
                                      {candidate.fullName}{" "}
                                      <span className="font-mono text-[10px] text-muted">
                                        ({candidate.memberId})
                                      </span>{" "}
                                      <span className="text-[10px] text-muted">
                                        {candidate.email}
                                      </span>
                                    </span>
                                    <span className="shrink-0 text-[10px]">
                                      {isCurrent
                                        ? "Current"
                                        : isSelected
                                          ? "Selected"
                                          : "Select"}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {selectedNewSponsor && (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-royal/30 bg-royal/5 p-2 dark:border-gold/30 dark:bg-gold/5">
                              <Input
                                value={sponsorChangeReason}
                                onChange={(e) => setSponsorChangeReason(e.target.value)}
                                placeholder="Reason for reassignment (optional)..."
                                className="h-8 flex-1 text-xs"
                              />
                              <Button
                                size="sm"
                                className="h-8 text-[11px]"
                                disabled={sponsorChanging}
                                onClick={() =>
                                  void submitSponsorChange(
                                    detail.profile.userId,
                                    selectedNewSponsor.userId,
                                    `${selectedNewSponsor.fullName} (${selectedNewSponsor.memberId})`
                                  )
                                }
                              >
                                {sponsorChanging ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <GitBranch className="h-3.5 w-3.5" />
                                )}
                                Move under {selectedNewSponsor.fullName}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Recent Qualification History */}
                    {detail.qualificationHistory.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                          Recent Qualification Transitions
                        </h3>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Trigger</TableHead>
                              <TableHead>Progress</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Timestamp</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {detail.qualificationHistory.slice(0, 8).map((q) => (
                              <TableRow key={q.id}>
                                <TableCell className="text-xs capitalize">
                                  {q.trigger_event.replace(/_/g, " ")}
                                </TableCell>
                                <TableCell className="font-mono-tabular text-xs">
                                  {q.eligible_direct_referral_count}/{q.matching_requirement} ({q.eligible_downline_activity_count} act)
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
                      </div>
                    )}
                  </div>
                )}

                {/* DETAIL TAB: DIRECT REFERRALS */}
                {detailTab === "directs" && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User</TableHead>
                        <TableHead>Downline</TableHead>
                        <TableHead>Activity</TableHead>
                        <TableHead>Matching</TableHead>
                        <TableHead>Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.directReferrals.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-xs text-muted">
                            No direct referrals yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        detail.directReferrals.map((dr) => (
                          <TableRow key={dr.userId}>
                            <TableCell className="text-xs">
                              <p className="font-semibold text-heading">{dr.fullName}</p>
                              <p className="font-mono-tabular text-[11px] text-muted">
                                {dr.memberId} · {dr.email}
                              </p>
                            </TableCell>
                            <TableCell className="font-mono-tabular text-xs">
                              {dr.totalDownlineCount}
                            </TableCell>
                            <TableCell className="font-mono-tabular text-xs">
                              {dr.eligibleActivityCount}
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={dr.matchingQualificationStatus} />
                            </TableCell>
                            <TableCell>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => void openUserDetail(dr.userId)}
                              >
                                Inspect
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                )}

                {/* DETAIL TAB: LEVEL-WISE BREAKDOWN */}
                {detailTab === "levels" && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Level</TableHead>
                        <TableHead>Members</TableHead>
                        <TableHead>KYC Verified</TableHead>
                        <TableHead>Eligible Activity</TableHead>
                        <TableHead>Match Status</TableHead>
                        {detail.permissions.canViewCommissions && <TableHead>Approved Rewards</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.levelBreakdown.map((lb) => (
                        <TableRow key={lb.level}>
                          <TableCell className="text-xs font-bold">{lb.label}</TableCell>
                          <TableCell className="font-mono-tabular text-xs">{lb.memberCount}</TableCell>
                          <TableCell className="font-mono-tabular text-xs">{lb.verifiedCount}</TableCell>
                          <TableCell className="font-mono-tabular text-xs">{lb.eligibleActivityCount}</TableCell>
                          <TableCell>
                            <StatusBadge status={lb.matchingStatus} />
                          </TableCell>
                          {detail.permissions.canViewCommissions && (
                            <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {lb.approvedRewardsTotal ?? "0.00"} USDT
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}

                {/* DETAIL TAB: REWARD HISTORY */}
                {detailTab === "rewards" && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Level</TableHead>
                        <TableHead>Activity Ref</TableHead>
                        <TableHead>Matching</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.rewardHistory.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-xs text-muted">
                            No referral rewards recorded for this user.
                          </TableCell>
                        </TableRow>
                      ) : (
                        detail.rewardHistory.map((rw) => (
                          <TableRow key={rw.id}>
                            <TableCell className="font-mono-tabular text-xs font-bold">
                              L{rw.level}
                            </TableCell>
                            <TableCell className="font-mono-tabular text-xs">
                              {rw.activity_reference_id}
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={rw.matching_status} />
                            </TableCell>
                            <TableCell className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatUsdt(rw.reward_amount, 4)} USDT
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={rw.status} />
                            </TableCell>
                            <TableCell className="text-xs text-muted">
                              {formatUtcDate(rw.created_at)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                )}

                {/* DETAIL TAB: INVESTMENTS & TRANSACTIONS */}
                {detailTab === "financial" && (
                  <div className="space-y-4">
                    {detail.walletSummary && (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[
                          ["Available", detail.walletSummary.availableBalance],
                          ["Invested", detail.walletSummary.investedBalance],
                          ["ROI Wallet", detail.walletSummary.roiBalance],
                          ["Referral Wallet", detail.walletSummary.referralBalance],
                        ].map(([lbl, val]) => (
                          <div key={lbl} className="rounded-lg border border-hairline bg-subtle/50 p-3">
                            <p className="text-[11px] text-muted">{lbl}</p>
                            <p className="font-mono-tabular text-sm font-bold text-heading">
                              {val} USDT
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                        Investment Positions
                      </h3>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Plan</TableHead>
                            <TableHead>Principal</TableHead>
                            <TableHead>Paid ROI</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.investmentHistory.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={4} className="text-center text-xs text-muted">
                                No investment positions.
                              </TableCell>
                            </TableRow>
                          ) : (
                            detail.investmentHistory.map((inv) => (
                              <TableRow key={inv.id}>
                                <TableCell className="text-xs font-medium">{inv.product_name}</TableCell>
                                <TableCell className="font-mono-tabular text-xs">
                                  {formatUsdt(inv.principal_amount)} USDT
                                </TableCell>
                                <TableCell className="font-mono-tabular text-xs text-emerald-700 dark:text-emerald-400">
                                  {formatUsdt(inv.total_distributions_paid)} USDT
                                </TableCell>
                                <TableCell>
                                  <StatusBadge status={inv.status} />
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                        Recent Ledger Transactions
                      </h3>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Type</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Date</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.transactionHistory.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={4} className="text-center text-xs text-muted">
                                No ledger transactions.
                              </TableCell>
                            </TableRow>
                          ) : (
                            detail.transactionHistory.map((tx) => (
                              <TableRow key={tx.id}>
                                <TableCell className="text-xs capitalize">
                                  {tx.transaction_type.replace(/_/g, " ")}
                                </TableCell>
                                <TableCell className="font-mono-tabular text-xs font-medium">
                                  {formatUsdt(tx.amount)} USDT
                                </TableCell>
                                <TableCell>
                                  <StatusBadge status={tx.status} />
                                </TableCell>
                                <TableCell className="text-xs text-muted">
                                  {formatUtcDate(tx.created_at)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                {/* DETAIL TAB: AUDIT HISTORY */}
                {detailTab === "audit" && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Event</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.auditHistory.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-xs text-muted">
                            No hierarchy audit events recorded yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        detail.auditHistory.map((a) => (
                          <TableRow key={a.id}>
                            <TableCell className="text-xs font-medium capitalize">
                              {a.action_type.replace(/_/g, " ")}
                            </TableCell>
                            <TableCell className="text-xs text-muted">
                              {a.actor_email ?? "System"}
                            </TableCell>
                            <TableCell className="text-xs uppercase">{a.actor_role ?? "—"}</TableCell>
                            <TableCell className="text-xs text-muted">
                              {formatUtcDate(a.created_at)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
