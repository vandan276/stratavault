"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Filter,
  FolderTree,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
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

interface TeamNode {
  userId: string;
  memberId: string;
  fullName: string;
  phoneNumber: string | null;
  countryCode: string;
  referralCode: string | null;
  registeredAt: string;
  sponsorUserId: string | null;
  sponsorMemberId: string | null;
  relativeLevel: number;
  directReferralCount: number;
  eligibleDirectReferralCount: number;
  totalDownlineCount: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  matchingQualificationStatus: string;
  accountStatus: string;
  hasChildren: boolean;
  pathFromYou?: Array<{
    userId: string;
    memberId: string;
    fullName: string;
    relativeLevel: number;
  }>;
}

interface TeamAnalytics {
  totalTeamMembers: number;
  directReferrals: number;
  activeMembers: number;
  qualifiedMembers: number;
  partiallyQualifiedMembers: number;
  totalEligibleActivities: number;
  deepestLevel: number;
  membersByLevel: Array<{
    level: number;
    label: string;
    memberCount: number;
    eligibleActivityCount: number;
  }>;
}

interface ChildBranchState {
  expanded: boolean;
  loading: boolean;
  nodes: TeamNode[];
  page: number;
  hasMore: boolean;
  total: number;
}

export default function UserTeamHierarchyPage() {
  const [rootNode, setRootNode] = useState<TeamNode | null>(null);
  const [referralCode, setReferralCode] = useState("");
  const [referralUrl, setReferralUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const [nodes, setNodes] = useState<TeamNode[]>([]);
  const [analytics, setAnalytics] = useState<TeamAnalytics | null>(null);
  const [mode, setMode] = useState<string>("tree");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [childrenMap, setChildrenMap] = useState<Record<string, ChildBranchState>>({});

  // Search & filters
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [matchingStatus, setMatchingStatus] = useState("");
  const [accountStatus, setAccountStatus] = useState("");
  const [showFilters, setShowFilters] = useState(true);

  // Flat Complete Downline Subtree Explorer
  const [downlineRoot, setDownlineRoot] = useState<{
    userId: string;
    memberId: string;
    fullName: string;
  } | null>(null);
  const [downlineMembers, setDownlineMembers] = useState<TeamNode[]>([]);
  const [downlineLoading, setDownlineLoading] = useState(false);
  const [downlinePage, setDownlinePage] = useState(1);
  const [downlineTotal, setDownlineTotal] = useState(0);
  const [downlineHasMore, setDownlineHasMore] = useState(false);
  const [downlineDepthFilter, setDownlineDepthFilter] = useState("all");

  const buildQuery = useCallback(
    (overrides?: { page?: number; includeAnalytics?: boolean; level?: string }) => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      const activeLevel = overrides?.level !== undefined ? overrides.level : level;
      if (activeLevel) qs.set("level", activeLevel);
      if (matchingStatus) qs.set("matchingStatus", matchingStatus);
      if (accountStatus) qs.set("accountStatus", accountStatus);
      qs.set("page", String(overrides?.page ?? page));
      qs.set("limit", "25");
      if (overrides?.includeAnalytics) qs.set("includeAnalytics", "true");
      return qs.toString();
    },
    [search, level, matchingStatus, accountStatus, page]
  );

  const loadHierarchy = useCallback(
    async (targetPage = 1, includeAnalytics = true, overrideLevel?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/referrals/hierarchy?${buildQuery({
            page: targetPage,
            includeAnalytics,
            level: overrideLevel,
          })}`
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to load team hierarchy.");
          return;
        }
        setRootNode(data.rootNode ?? null);
        setReferralCode(data.referralCode ?? "");
        setReferralUrl(data.referralUrl ?? "");
        setNodes(data.nodes ?? []);
        setMode(data.mode ?? "tree");
        setPage(data.pagination?.page ?? targetPage);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
        if (data.analytics !== undefined) setAnalytics(data.analytics);
      } catch {
        setError("Network error while loading your team hierarchy.");
      } finally {
        setLoading(false);
      }
    },
    [buildQuery]
  );

  useEffect(() => {
    let active = true;
    const url = `/api/referrals/hierarchy?${buildQuery({
      page: 1,
      includeAnalytics: true,
    })}`;
    fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data.error || "Failed to load team hierarchy.");
          setLoading(false);
          return;
        }
        setRootNode(data.rootNode ?? null);
        setReferralCode(data.referralCode ?? "");
        setReferralUrl(data.referralUrl ?? "");
        setNodes(data.nodes ?? []);
        setMode(data.mode ?? "tree");
        setPage(data.pagination?.page ?? 1);
        setTotal(data.pagination?.total ?? 0);
        setTotalPages(data.pagination?.totalPages ?? 1);
        if (data.analytics !== undefined) setAnalytics(data.analytics);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while loading your team hierarchy.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildQuery]);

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
        `/api/referrals/hierarchy?parentUserId=${parentUserId}&page=1&limit=25`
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
      `/api/referrals/hierarchy?parentUserId=${parentUserId}&page=${nextPage}&limit=25`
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

  async function loadCompleteDownline(
    target: { userId: string; memberId: string; fullName: string },
    targetPage = 1,
    depth = "all",
    append = false
  ) {
    setDownlineRoot(target);
    setDownlineDepthFilter(depth);
    setDownlineLoading(true);
    try {
      const qs = new URLSearchParams({
        view: "downline",
        targetUserId: target.userId,
        page: String(targetPage),
        limit: "50",
        depth,
      });
      const res = await fetch(`/api/referrals/hierarchy?${qs.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setDownlineMembers((prev) =>
          append ? [...prev, ...(data.members ?? [])] : (data.members ?? [])
        );
        setDownlinePage(data.pagination?.page ?? targetPage);
        setDownlineTotal(data.pagination?.total ?? 0);
        setDownlineHasMore(Boolean(data.pagination?.hasMore));
      } else {
        setError(data.error || "Failed to load downline subtree.");
      }
    } finally {
      setDownlineLoading(false);
    }
  }

  function resetFilters() {
    setSearch("");
    setLevel("");
    setMatchingStatus("");
    setAccountStatus("");
    setPage(1);
    setChildrenMap({});
  }

  function copyInviteLink() {
    if (!referralUrl) return;
    void navigator.clipboard.writeText(referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function renderTreeNode(node: TeamNode, visualDepth: number) {
    const branch = childrenMap[node.userId];
    const isExpanded = Boolean(branch?.expanded);

    return (
      <div key={node.userId} className="select-none">
        <div
          style={{ marginLeft: `${Math.min(visualDepth, 8) * 20}px` }}
          className="group flex flex-col gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-3 shadow-xs transition-colors hover:border-[#166534]/35 hover:bg-subtle/60 dark:border-hairline dark:bg-surface dark:hover:border-[#b8f22c]/35 dark:hover:bg-subtle/60 sm:flex-row sm:items-center sm:justify-between"
        >
          {/* Left: Expand Chevron + Member Identity */}
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => node.hasChildren && void toggleExpandNode(node.userId)}
              disabled={!node.hasChildren}
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs transition-colors ${
                node.hasChildren
                  ? "cursor-pointer border-[#166534]/25 bg-[#e6f8b5]/80 text-[#0d3116] hover:bg-[#d9f786] dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/15 dark:text-[#ccf852]"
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
              {node.pathFromYou && node.pathFromYou.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted">
                  <span className="font-semibold uppercase text-[#166534] dark:text-[#b8f22c]">
                    Path:
                  </span>
                  {node.pathFromYou.map((anc) => (
                    <span key={anc.userId} className="inline-flex items-center gap-1">
                      <span className="font-mono-tabular">
                        {anc.relativeLevel === 0 ? "YOU" : `${anc.memberId} (${anc.fullName})`}
                      </span>
                      <span>→</span>
                    </span>
                  ))}
                  <span className="font-mono-tabular font-bold text-heading">{node.memberId}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={node.relativeLevel === 1 ? "violet" : "outline"}
                  className="font-mono-tabular text-[10px]"
                >
                  L{node.relativeLevel}
                </Badge>
                <span className="text-sm font-bold text-heading">
                  {node.fullName}
                </span>
                <span className="font-mono-tabular rounded border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  {node.memberId}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                <span>
                  Sponsor:{" "}
                  <strong className="font-mono-tabular text-body">
                    {node.sponsorMemberId ?? "YOU"}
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
                    Code:{" "}
                    <strong className="font-mono-tabular text-body">{node.referralCode}</strong>
                  </span>
                )}
                {node.phoneNumber && (
                  <span>
                    Phone:{" "}
                    <strong className="font-mono-tabular text-body">{node.phoneNumber}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Telemetry Pills + Actions */}
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] dark:border-hairline dark:bg-subtle">
              <span>
                Direct:{" "}
                <strong className="font-mono-tabular text-heading">
                  {node.directReferralCount}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Team:{" "}
                <strong className="font-mono-tabular text-heading">
                  {node.totalDownlineCount}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Activity:{" "}
                <strong className="font-mono-tabular text-[#166534] dark:text-[#b8f22c]">
                  {node.eligibleActivityCount}
                </strong>
              </span>
            </div>

            <StatusBadge status={node.matchingQualificationStatus} />
            <StatusBadge status={node.accountStatus} />

            {node.totalDownlineCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 border-hairline text-[11px] text-[#166534] hover:bg-subtle dark:border-[#b8f22c]/30 dark:text-[#b8f22c]"
                onClick={() =>
                  void loadCompleteDownline({
                    userId: node.userId,
                    memberId: node.memberId,
                    fullName: node.fullName,
                  })
                }
              >
                View Subtree
              </Button>
            )}
          </div>
        </div>

        {/* Lazy-Loaded Children Subtree */}
        {isExpanded && branch && (
          <div className="mt-1.5 space-y-1.5 border-l-2 border-[#166534]/25 pl-2 dark:border-[#b8f22c]/30">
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
                  {branch.loading
                    ? "Loading more..."
                    : `Load more referrals (${branch.nodes.length}/${branch.total})`}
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
          <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/20 bg-[#e6f8b5] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#0d3116] dark:border-[#b8f22c]/25 dark:bg-[#b8f22c]/12 dark:text-[#ccf852]">
            <FolderTree className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Royalty 7 · Multi-Generation Team Tree
          </div>
          <h1 className="font-display mt-2 text-2xl font-bold text-heading sm:text-3xl">
            My Team Hierarchy
          </h1>
          <p className="text-sm text-muted">
            Explore every generation in your referral downline, expand branches on demand, and
            track team activity across Levels 1–7 and beyond.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {referralCode && (
            <Button size="sm" variant="outline" onClick={copyInviteLink}>
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" /> Invite Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" /> Copy Invite ({referralCode})
                </>
              )}
            </Button>
          )}
          {rootNode && analytics && analytics.totalTeamMembers > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void loadCompleteDownline({
                  userId: rootNode.userId,
                  memberId: rootNode.memberId,
                  fullName: `${rootNode.fullName} (Your Complete Team)`,
                })
              }
            >
              <Users className="h-4 w-4" /> Flat Team Table
            </Button>
          )}
          <Button size="sm" asChild>
            <Link href="/dashboard/referrals">Referral &amp; Matching</Link>
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Team Analytics KPI Strip */}
      {analytics && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              {
                label: "Total Team",
                val: analytics.totalTeamMembers,
                cls: "text-[#166534] dark:text-[#b8f22c]",
              },
              {
                label: "Directs (L1)",
                val: analytics.directReferrals,
                cls: "text-emerald-700 dark:text-emerald-400",
              },
              {
                label: "Deepest Level",
                val: analytics.deepestLevel > 0 ? `L${analytics.deepestLevel}` : "—",
                cls: "text-[#166534] dark:text-[#b8f22c]",
              },
              {
                label: "Members",
                val: analytics.activeMembers,
                cls: "text-emerald-700 dark:text-emerald-400",
              },
              {
                label: "Qualified",
                val: analytics.qualifiedMembers,
                cls: "text-emerald-700 dark:text-emerald-400",
              },
              {
                label: "Team Activities",
                val: analytics.totalEligibleActivities,
                cls: "text-amber-700 dark:text-amber-300",
              },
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

          {/* Members by Level Strip (Clickable Filter Tiles) */}
          <Card className="bg-white dark:bg-surface">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-heading">
                Your Team by Generation Level (Click any level to filter)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                {analytics.membersByLevel.map((lvl) => {
                  const key = lvl.level === 8 ? "8+" : String(lvl.level);
                  const isSelected = level === key;
                  return (
                    <button
                      type="button"
                      key={lvl.level}
                      onClick={() => {
                        const next = isSelected ? "" : key;
                        setLevel(next);
                        setPage(1);
                      }}
                      className={`cursor-pointer rounded-xl border p-3 text-center transition-colors ${
                        isSelected
                          ? "border-[#166534] bg-[#e6f8b5]/65 dark:border-[#b8f22c] dark:bg-[#b8f22c]/14"
                          : "border-slate-200 bg-slate-50/70 hover:border-[#166534]/35 dark:hover:border-[#b8f22c]/35 dark:border-hairline dark:bg-subtle/60"
                      }`}
                    >
                      <p className="text-[11px] font-bold text-[#166534] dark:text-[#b8f22c]">
                        {lvl.label}
                      </p>
                      <p className="font-mono-tabular mt-1 text-lg font-bold text-heading">
                        {lvl.memberCount}
                      </p>
                      <p className="text-[10px] text-muted">members</p>
                      <p className="mt-1 border-t border-hairline pt-1 font-mono-tabular text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {lvl.eligibleActivityCount} act
                      </p>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <Card className="border-hairline bg-surface">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
              Search &amp; Filter Your Team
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
                className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
                onClick={() => void loadHierarchy(1, true)}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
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
              placeholder="Search your team by Member ID, Name, Phone, Referral Code, or Sponsor ID..."
              className="flex-1"
            />
            <Button
              type="button"
              onClick={() => void loadHierarchy(1, false)}
              className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
            >
              <Search className="h-4 w-4" /> Search Team
            </Button>
          </div>

          {showFilters && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Generation Level
                </label>
                <Select value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option value="">Tree View (All Levels)</option>
                  <option value="1">Level 1 (Directs)</option>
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
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Matching Status
                </label>
                <Select
                  value={matchingStatus}
                  onChange={(e) => setMatchingStatus(e.target.value)}
                >
                  <option value="">All Matching</option>
                  <option value="Qualified">Qualified</option>
                  <option value="Partially Qualified">Partially Qualified</option>
                  <option value="Not Qualified">Not Qualified</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted">
                  Account Status
                </label>
                <Select
                  value={accountStatus}
                  onChange={(e) => setAccountStatus(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </Select>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Interactive Lazy-Loaded Team Hierarchy Tree */}
      <Card className="bg-white dark:bg-surface">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-heading">
              <GitBranch className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
              {mode === "search_results"
                ? `Filtered Team Members (${total})`
                : `Your Referral Hierarchy Tree (${total} direct referrals)`}
            </CardTitle>
            <CardDescription>
              Click any chevron next to a member to expand their downline branches generation by
              generation.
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
        <CardContent className="space-y-3">
          {/* Root Member Banner (YOU) */}
          {rootNode && mode === "tree" && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#166534]/35 bg-[#edf7d6]/70 px-4 py-3 dark:border-[#b8f22c]/35 dark:bg-[#16260f] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="violet" className="font-mono-tabular text-[10px]">
                  YOU · ROOT
                </Badge>
                <span className="text-sm font-bold text-heading">{rootNode.fullName}</span>
                <span className="font-mono-tabular rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  {rootNode.memberId}
                </span>
                {rootNode.referralCode && (
                  <span className="text-xs text-muted">
                    Code: <strong className="font-mono-tabular text-body">{rootNode.referralCode}</strong>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted">
                  Directs:{" "}
                  <strong className="font-mono-tabular text-heading">
                    {rootNode.directReferralCount}
                  </strong>
                </span>
                <span className="text-muted">·</span>
                <span className="text-muted">
                  Total Team:{" "}
                  <strong className="font-mono-tabular text-heading">
                    {rootNode.totalDownlineCount}
                  </strong>
                </span>
                <StatusBadge status={rootNode.matchingQualificationStatus} />
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading your team hierarchy...
            </div>
          ) : nodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline py-10 text-center space-y-2">
              <p className="text-sm font-medium text-heading">
                {mode === "search_results"
                  ? "No team members match your current search or filter."
                  : "No direct referrals in your hierarchy yet."}
              </p>
              <p className="text-xs text-muted">
                {mode === "search_results"
                  ? "Try clearing filters to return to your full team tree."
                  : "Share your personal referral link to start building your multi-level team."}
              </p>
              {mode === "tree" && referralCode && (
                <Button size="sm" variant="outline" onClick={copyInviteLink} className="mt-2">
                  <Copy className="h-3.5 w-3.5" /> Copy My Referral Link
                </Button>
              )}
            </div>
          ) : (
            <div
              className={`space-y-2 overflow-x-auto pb-2 ${
                mode === "tree" ? "border-l-2 border-[#166534]/30 pl-3 dark:border-[#b8f22c]/35" : ""
              }`}
            >
              {nodes.map((node) => renderTreeNode(node, 0))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Complete Downline Flat Explorer */}
      {downlineRoot && (
        <Card className="border-hairline bg-surface">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-heading">
                <Users className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                Complete Downline — {downlineRoot.fullName} ({downlineRoot.memberId})
              </CardTitle>
              <CardDescription>
                Showing {downlineMembers.length} of {downlineTotal} downline members across all
                generations.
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
                <X className="h-4 w-4" /> Close
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {downlineLoading && downlineMembers.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading complete downline...
              </div>
            ) : downlineMembers.length === 0 ? (
              <p className="text-sm text-muted">No downline members found for this generation.</p>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Gen</TableHead>
                      <TableHead>Member</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Sponsor</TableHead>
                      <TableHead>Direct / Team</TableHead>
                      <TableHead>Activity</TableHead>
                      <TableHead>Matching</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Joined</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {downlineMembers.map((m) => (
                      <TableRow key={m.userId}>
                        <TableCell>
                          <Badge variant="outline" className="font-mono-tabular text-[11px]">
                            L{m.relativeLevel}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-semibold text-heading">{m.fullName}</p>
                          <p className="font-mono-tabular text-[11px] text-muted">
                            {m.memberId}
                            {m.referralCode ? ` · ${m.referralCode}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs text-body">
                          {m.phoneNumber ?? "—"}
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs text-muted">
                          {m.sponsorMemberId ?? "—"}
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs">
                          {m.directReferralCount} / {m.totalDownlineCount}
                        </TableCell>
                        <TableCell className="font-mono-tabular text-xs font-semibold text-[#166534] dark:text-[#b8f22c]">
                          {m.eligibleActivityCount}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={m.matchingQualificationStatus} />
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={m.accountStatus} />
                        </TableCell>
                        <TableCell className="text-xs text-muted">
                          {formatUtcDate(m.registeredAt)}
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
                        : `Load More (${downlineMembers.length}/${downlineTotal})`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
