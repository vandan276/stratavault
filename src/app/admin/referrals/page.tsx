"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Coins, Download, FolderTree } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

interface ReferralLevelRow {
  level: number;
  proposed_percentage: string;
  approved_percentage: string;
  is_active: boolean;
  eligibility_rule: string;
  legal_approved: boolean;
  legal_approval_ref: string | null;
  funding_source_verified: boolean;
  funding_source_description: string | null;
}

interface ReferralRewardRow {
  id: string;
  beneficiary_email: string;
  source_email: string;
  level: number;
  activity_type: string;
  funding_source_reference: string;
  reward_rate_percent: string;
  reward_amount: string;
  status: string;
  created_at: string;
}

export default function AdminReferralsPage() {
  const [levels, setLevels] = useState<ReferralLevelRow[]>([]);
  const [rewards, setRewards] = useState<ReferralRewardRow[]>([]);
  const [stats, setStats] = useState<{ total_links: string; direct_links: string } | null>(null);
  const [pctMap, setPctMap] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/referrals");
    if (res.ok) {
      const data = await res.json();
      setLevels(data.levels);
      setRewards(data.rewards);
      setStats(data.stats);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/referrals").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setLevels(data.levels);
        setRewards(data.rewards);
        setStats(data.stats);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function runAction(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/referrals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Action failed.");
    else {
      setNotice("Referral governance updated.");
      await load();
    }
  }

  async function downloadHierarchyExport(format: "csv" | "xlsx") {
    const res = await fetch(`/api/admin/referrals/hierarchy/export?format=${format}`);
    if (!res.ok) {
      setError("Unable to export hierarchy report.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `royalty7-referral-hierarchy.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Referral Governance</h1>
          <p className="text-sm text-muted">
            Total tree edges: {stats?.total_links ?? "0"} (Direct L1: {stats?.direct_links ?? "0"}).
            Proposed rates remain disabled until independent legal and revenue-funding attestation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="bg-[#0d2b14] text-[#d5fa69] hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
            asChild
          >
            <Link href="/admin/referrals/hierarchy">
              <FolderTree className="h-4 w-4" /> Complete Hierarchy
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/referrals/commissions">
              <Coins className="h-4 w-4" /> Commission Management
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void downloadHierarchyExport("csv")}
          >
            <Download className="h-4 w-4" /> Hierarchy CSV
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void downloadHierarchyExport("xlsx")}
          >
            <Download className="h-4 w-4" /> Hierarchy Excel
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

      <Card>
        <CardHeader>
          <CardTitle>7-Level Commission Rates &amp; Controls</CardTitle>
          <CardDescription>
            Adjust commission percentages (%) for Levels 1–7 and activate or pause each level
            directly. Active levels automatically credit eligible uplines&apos; Referral Wallets on
            confirmed downline deposits — any upline who has not deposited or invested permanently
            forfeits that commission.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Level</TableHead>
                <TableHead>Default %</TableHead>
                <TableHead>Active %</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Controls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {levels.map((l) => {
                const effectivePct =
                  pctMap[l.level] ??
                  (Number(l.approved_percentage) > 0
                    ? l.approved_percentage
                    : l.proposed_percentage);
                return (
                  <TableRow key={l.level}>
                    <TableCell className="text-xs font-semibold text-heading">Level {l.level}</TableCell>
                    <TableCell className="font-mono-tabular text-xs text-muted">
                      {l.proposed_percentage}%
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                      {l.approved_percentage}%
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={l.is_active ? "active" : "draft"} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Input
                          className="h-7 w-24 font-mono-tabular text-xs"
                          value={effectivePct}
                          onChange={(e) =>
                            setPctMap((p) => ({ ...p, [l.level]: e.target.value }))
                          }
                          aria-label={`Level ${l.level} percentage`}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            runAction({
                              action: "configure_level",
                              level: l.level,
                              approvedPercentage: effectivePct,
                              isActive: l.is_active,
                            })
                          }
                        >
                          Save %
                        </Button>
                        <Button
                          size="sm"
                          variant={l.is_active ? "destructive" : "success"}
                          className="h-7 text-[11px]"
                          onClick={() =>
                            runAction({
                              action: "configure_level",
                              level: l.level,
                              approvedPercentage: effectivePct,
                              isActive: !l.is_active,
                            })
                          }
                        >
                          {l.is_active ? "Pause" : "Activate"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Referral Reward Eligibility &amp; Settlement Queue</CardTitle>
        </CardHeader>
        <CardContent>
          {rewards.length === 0 ? (
            <p className="text-sm text-muted">No referral rewards recorded.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Beneficiary</TableHead>
                  <TableHead>Source Activity</TableHead>
                  <TableHead>Level / Rate</TableHead>
                  <TableHead>Funding Ref</TableHead>
                  <TableHead>Reward</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rewards.map((rw) => (
                  <TableRow key={rw.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-heading">{rw.beneficiary_email}</p>
                      <p className="text-[11px] text-muted">From: {rw.source_email}</p>
                    </TableCell>
                    <TableCell className="text-xs capitalize">
                      {rw.activity_type.replace(/_/g, " ")}
                      <p className="text-[11px] text-muted">{formatUtcDate(rw.created_at)}</p>
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      L{rw.level} · {rw.reward_rate_percent}%
                    </TableCell>
                    <TableCell className="text-xs text-body">
                      {rw.funding_source_reference}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(rw.reward_amount, 4)} USDT
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={rw.status} />
                    </TableCell>
                    <TableCell>
                      {rw.status === "pending" && (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="success"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "review_reward",
                                rewardId: rw.id,
                                decision: "approve_and_credit",
                              })
                            }
                          >
                            Approve &amp; Credit
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "review_reward",
                                rewardId: rw.id,
                                decision: "suspend",
                                reason: "Suspended by Compliance/Referral review",
                              })
                            }
                          >
                            Suspend
                          </Button>
                        </div>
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
  );
}
