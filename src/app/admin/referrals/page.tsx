"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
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
  const [refMap, setRefMap] = useState<Record<number, string>>({});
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
        <div className="flex gap-2">
          <Button size="sm" variant="outline" asChild>
            <a href="/api/admin/reports?kind=referrals&format=csv">
              <Download className="h-4 w-4" /> Export CSV
            </a>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <a href="/api/admin/reports?kind=referrals&format=xlsx">
              <Download className="h-4 w-4" /> Export Excel
            </a>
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
          <CardTitle>7-Level Governance &amp; Activation Matrix</CardTitle>
          <CardDescription>
            Levels cannot activate without legal approval ref and external revenue funding source description.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Level</TableHead>
                <TableHead>Proposed (Draft)</TableHead>
                <TableHead>Approved %</TableHead>
                <TableHead>Attestations</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Controls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {levels.map((l) => (
                <TableRow key={l.level}>
                  <TableCell className="text-xs font-semibold text-heading">Level {l.level}</TableCell>
                  <TableCell className="font-mono-tabular text-xs text-muted">
                    {l.proposed_percentage}%
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs font-medium text-heading">
                    {l.approved_percentage}%
                  </TableCell>
                  <TableCell className="text-xs">
                    <p>Legal: {l.legal_approved ? l.legal_approval_ref || "Approved" : "Pending"}</p>
                    <p className="text-muted">
                      Funding: {l.funding_source_verified ? "Verified" : "Unverified"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={l.is_active ? "active" : "draft"} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      <Input
                        className="h-7 w-20 text-xs"
                        placeholder={l.approved_percentage}
                        value={pctMap[l.level] ?? ""}
                        onChange={(e) =>
                          setPctMap((p) => ({ ...p, [l.level]: e.target.value }))
                        }
                      />
                      <Input
                        className="h-7 w-36 text-xs"
                        placeholder="Legal Approval Ref"
                        value={refMap[l.level] ?? ""}
                        onChange={(e) =>
                          setRefMap((p) => ({ ...p, [l.level]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        variant={l.is_active ? "destructive" : "success"}
                        className="h-7 text-[11px]"
                        onClick={() =>
                          runAction({
                            action: "configure_level",
                            level: l.level,
                            approvedPercentage: pctMap[l.level] || l.approved_percentage,
                            isActive: !l.is_active,
                            legalApprovalRef: refMap[l.level] || undefined,
                            fundingSourceDescription: refMap[l.level]
                              ? "Independent audited platform revenue pool"
                              : undefined,
                          })
                        }
                      >
                        {l.is_active ? "Deactivate" : "Approve & Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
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
