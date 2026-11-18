"use client";

import { useEffect, useState } from "react";
import { Check, Copy, GitBranch, ShieldAlert, Users } from "lucide-react";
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

interface ReferralDashboardData {
  referralCode: string;
  referralUrl: string;
  directReferrals: number;
  totalNetworkMembers: number;
  approvedRewardsTotal: string;
  pendingRewardsTotal: string;
  reversedRewardsTotal: string;
  programActive: boolean;
  levelSummary: Array<{
    level: number;
    isActive: boolean;
    approvedPercentage: string;
    memberCount: number;
    verifiedMemberCount: number;
    approvedRewardsTotal: string;
  }>;
  treeNodes: Array<{
    id: string;
    level: number;
    memberIdentifier: string;
    status: string;
    kycVerified: boolean;
    joinedAt: string;
  }>;
  rewardsHistory: Array<{
    id: string;
    level: number;
    activity_type: string;
    funding_source_reference: string;
    reward_rate_percent: string;
    reward_amount: string;
    status: string;
    created_at: string;
  }>;
}

export default function ReferralsPage() {
  const [data, setData] = useState<ReferralDashboardData | null>(null);
  const [copied, setCopied] = useState(false);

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Referral Programme</h1>
        <p className="text-sm text-muted">
          Privacy-protected 7-level network tracking and independently funded revenue reward ledger.
        </p>
      </div>

      {data && !data.programActive && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" /> Referral Tiers Pending Legal &amp; Funding Approval
          </AlertTitle>
          <AlertDescription>
            Referral reward tiers remain inactive until independent legal approval and
            verified external revenue funding sources are attested. Network attribution is
            recorded cleanly, and zero recruitment-only or principal-sourced rewards are ever paid.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Your Referral Credentials</CardTitle>
          <CardDescription>Share your personal attribution link</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs text-muted">
              Code:{" "}
              <span className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-300">
                {data?.referralCode ?? "Loading..."}
              </span>
            </p>
            <p className="font-mono-tabular break-all text-xs text-heading">
              {data?.referralUrl ?? "—"}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={copyLink}>
            {copied ? <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied Link" : "Copy Referral URL"}
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Direct Referrals", val: String(data?.directReferrals ?? 0) },
          { label: "Total Network", val: String(data?.totalNetworkMembers ?? 0) },
          { label: "Approved Rewards", val: `${data?.approvedRewardsTotal ?? "0.00"} USDT`, cls: "text-emerald-700 dark:text-emerald-400" },
          { label: "Pending Rewards", val: `${data?.pendingRewardsTotal ?? "0.00"} USDT`, cls: "text-amber-700 dark:text-amber-300" },
          { label: "Reversed Rewards", val: `${data?.reversedRewardsTotal ?? "0.00"} USDT`, cls: "text-red-700 dark:text-red-400" },
        ].map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">{c.label}</span>
            </CardHeader>
            <CardContent>
              <p className={`font-mono-tabular text-xl font-semibold ${c.cls ?? "text-heading"}`}>
                {c.val}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            7-Level Referral Network Tree
          </CardTitle>
          <CardDescription>
            Downstream personal information is strictly redacted for privacy compliance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {data?.levelSummary.map((lvl) => {
              const nodes = data.treeNodes.filter((n) => n.level === lvl.level);
              return (
                <div
                  key={lvl.level}
                  className="rounded-xl border border-hairline bg-subtle/60 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-heading">Level {lvl.level}</span>
                    <Badge variant={lvl.isActive ? "verified" : "secondary"}>
                      {lvl.isActive ? `${lvl.approvedPercentage}%` : "Inactive"}
                    </Badge>
                  </div>
                  <div className="flex justify-between text-xs text-muted">
                    <span>Members: {lvl.memberCount}</span>
                    <span>KYC: {lvl.verifiedMemberCount}</span>
                  </div>
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                    Rewards: {lvl.approvedRewardsTotal} USDT
                  </div>
                  {nodes.length > 0 && (
                    <div className="space-y-1 border-t border-hairline pt-2">
                      {nodes.slice(0, 5).map((n) => (
                        <div
                          key={n.id}
                          className="flex items-center justify-between text-[11px] text-body"
                        >
                          <span className="font-mono-tabular flex items-center gap-1">
                            <Users className="h-3 w-3 text-muted" />
                            {n.memberIdentifier}
                          </span>
                          <span className={n.kycVerified ? "text-emerald-700 dark:text-emerald-400" : "text-muted"}>
                            {n.kycVerified ? "KYC" : "Unverified"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Referral Reward History</CardTitle>
        </CardHeader>
        <CardContent>
          {!data || data.rewardsHistory.length === 0 ? (
            <p className="text-sm text-muted">No referral rewards recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Level</TableHead>
                  <TableHead>Activity Type</TableHead>
                  <TableHead>Funding Reference</TableHead>
                  <TableHead>Rate</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rewardsHistory.map((rw) => (
                  <TableRow key={rw.id}>
                    <TableCell className="text-xs font-medium text-heading">L{rw.level}</TableCell>
                    <TableCell className="text-xs capitalize">
                      {rw.activity_type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="text-xs text-body">
                      {rw.funding_source_reference}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {rw.reward_rate_percent}%
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(rw.reward_amount, 4)} USDT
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
    </div>
  );
}
