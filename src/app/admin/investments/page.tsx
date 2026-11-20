"use client";

import { useEffect, useState } from "react";
import { Plus, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { formatUsdt } from "@/lib/math/decimal";

interface AdminProductRow {
  id: string;
  code: string;
  name: string;
  minimum_investment: string;
  maximum_investment: string;
  duration_days: number;
  distribution_frequency: string;
  proposed_rate_percent: string;
  risk_classification: string;
  status: string;
  is_active: boolean;
  legal_approved: boolean;
  financial_approved: boolean;
  funding_model_approved: boolean;
}

interface AdminApplicationRow {
  id: string;
  user_email: string;
  product_name: string;
  amount: string;
  jurisdiction_code: string;
  status: string;
}

interface AdminPositionRow {
  id: string;
  user_email: string;
  product_name: string;
  principal_amount: string;
  total_distributions_paid: string;
  status: string;
  maturity_at: string;
}

export default function AdminInvestmentsPage() {
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [positions, setPositions] = useState<AdminPositionRow[]>([]);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [minInv, setMinInv] = useState("100");
  const [maxInv, setMaxInv] = useState("50000");
  const [days, setDays] = useState("30");
  const [freq, setFreq] = useState<"daily" | "weekly" | "monthly" | "maturity">("monthly");
  const [rate, setRate] = useState("0");
  const [risk, setRisk] = useState<"low" | "moderate" | "elevated" | "high">("moderate");

  const [approvalRefMap, setApprovalRefMap] = useState<Record<string, string>>({});
  const [distAmountMap, setDistAmountMap] = useState<Record<string, string>>({});
  const [distRefMap, setDistRefMap] = useState<Record<string, string>>({});

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/investments");
    if (res.ok) {
      const data = await res.json();
      setProducts(data.products);
      setApplications(data.applications);
      setPositions(data.positions);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/investments").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setProducts(data.products);
        setApplications(data.applications);
        setPositions(data.positions);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function runAction(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Action failed.");
    else {
      if (payload.action === "run_daily_roi") {
        setNotice(
          `Daily ROI settlement completed: ${data.settledCount ?? 0} payout(s) credited (${data.totalCreditedUsdt ?? "0.00"} USDT total).`
        );
      } else {
        setNotice("Investment governance action completed.");
      }
      await load();
    }
  }

  async function handleCreateDraft(e: React.FormEvent) {
    e.preventDefault();
    await runAction({
      action: "create_draft",
      payload: {
        code,
        name,
        description: `Draft product ${name} created for legal, financial, and funding model review.`,
        minimumInvestment: minInv,
        maximumInvestment: maxInv,
        durationDays: Number(days),
        distributionFrequency: freq,
        proposedRatePercent: rate,
        approvedReturnMethodology: "Variable externally funded revenue share (draft)",
        riskClassification: risk,
        principalRepaymentPolicy: "at_maturity",
        disclosureDocumentTitle: `${name} Risk Disclosure`,
        disclosureDocumentText:
          "Digital asset allocations carry capital risk. Returns are never guaranteed and are paid solely from audited external revenue pools.",
      },
    });
    setCode("");
    setName("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Investment Product Governance</h1>
          <p className="text-sm text-muted">
            Daily ROI payouts credit automatically at 12:00 AM IST (Mon–Fri) directly into users&apos; ROI Wallets.
          </p>
        </div>
        <Button
          size="sm"
          variant="success"
          onClick={() => runAction({ action: "run_daily_roi" })}
        >
          Run Due Daily ROI Payouts Now
        </Button>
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

      <Alert variant="warning">
        <AlertTitle className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" /> Regulatory Activation Guardrail
        </AlertTitle>
        <AlertDescription>
          PostgreSQL check constraint{" "}
          <code className="rounded bg-subtle px-1 font-mono-tabular">investment_product_approval_gate</code>{" "}
          enforces that no product (including the 7% daily / 20-day draft concept) can
          become active without recorded Legal, Financial, and Funding Model approvals.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Product Catalog &amp; Approval Gates</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Proposed Terms (Internal)</TableHead>
                <TableHead>Approvals</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Governance Controls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="text-xs">
                    <p className="font-medium text-heading">{p.name}</p>
                    <p className="font-mono-tabular text-[11px] text-muted">{p.code}</p>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    <p className="text-heading">
                      Min {formatUsdt(p.minimum_investment)} / Max {formatUsdt(p.maximum_investment)} USDT
                    </p>
                    <p className="text-muted">
                      {p.duration_days}d · {p.distribution_frequency} (Mon–Fri Only) · Draft Rate: {p.proposed_rate_percent}%
                    </p>
                  </TableCell>
                  <TableCell className="text-xs space-y-1">
                    <p>Legal: {p.legal_approved ? "✓" : "Pending"}</p>
                    <p>Financial &amp; Funding: {p.financial_approved && p.funding_model_approved ? "✓" : "Pending"}</p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={p.is_active ? "active" : p.status} />
                  </TableCell>
                  <TableCell className="space-y-1.5">
                    <Input
                      className="h-7 text-xs w-44"
                      placeholder="Approval / Policy Ref #"
                      value={approvalRefMap[p.id] ?? ""}
                      onChange={(e) =>
                        setApprovalRefMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                    />
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          runAction({
                            action: "governance",
                            productId: p.id,
                            approvalType: "legal",
                            approvalRef: approvalRefMap[p.id] || "LEGAL-MEMO-001",
                          })
                        }
                      >
                        Legal Sign-Off
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          runAction({
                            action: "governance",
                            productId: p.id,
                            approvalType: "financial_and_funding",
                            approvalRef: approvalRefMap[p.id] || "FIN-AUDIT-001",
                            fundingSourcePolicy: "Verified external revenue treasury pool",
                          })
                        }
                      >
                        Funding Sign-Off
                      </Button>
                      {!p.is_active ? (
                        <Button
                          size="sm"
                          variant="success"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            runAction({
                              action: "governance",
                              productId: p.id,
                              approvalType: "activate",
                            })
                          }
                        >
                          Activate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            runAction({
                              action: "governance",
                              productId: p.id,
                              approvalType: "pause",
                            })
                          }
                        >
                          Pause
                        </Button>
                      )}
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
          <CardTitle>Create New Draft Product</CardTitle>
          <CardDescription>New products always initialize as inactive drafts.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateDraft} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label>Code</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="SV-TREASURY-30" required />
            </div>
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="30-Day Liquidity Pool" required />
            </div>
            <div className="space-y-1">
              <Label>Min / Max (USDT)</Label>
              <div className="flex gap-1.5">
                <Input value={minInv} onChange={(e) => setMinInv(e.target.value)} />
                <Input value={maxInv} onChange={(e) => setMaxInv(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Duration (Days) &amp; Cadence</Label>
              <div className="flex gap-1.5">
                <Input value={days} onChange={(e) => setDays(e.target.value)} />
                <Select
                  value={freq}
                  onChange={(e) =>
                    setFreq(e.target.value as "daily" | "weekly" | "monthly" | "maturity")
                  }
                >
                  <option value="daily">daily</option>
                  <option value="weekly">weekly</option>
                  <option value="monthly">monthly</option>
                  <option value="maturity">maturity</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Draft Rate (%)</Label>
              <Input value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Risk Class</Label>
              <Select
                value={risk}
                onChange={(e) =>
                  setRisk(e.target.value as "low" | "moderate" | "elevated" | "high")
                }
              >
                <option value="low">low</option>
                <option value="moderate">moderate</option>
                <option value="elevated">elevated</option>
                <option value="high">high</option>
              </Select>
            </div>
            <div className="flex items-end">
              <Button type="submit">
                <Plus className="h-4 w-4" /> Save Inactive Draft
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Client Investment Allocations</CardTitle>
        </CardHeader>
        <CardContent>
          {applications.length === 0 ? (
            <p className="text-sm text-muted">No applications submitted.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Jurisdiction</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applications.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs font-medium text-heading">{a.user_email}</TableCell>
                    <TableCell className="text-xs">{a.product_name}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {formatUsdt(a.amount)} USDT
                    </TableCell>
                    <TableCell className="text-xs">{a.jurisdiction_code}</TableCell>
                    <TableCell>
                      <StatusBadge status={a.status} />
                    </TableCell>
                    <TableCell>
                      {a.status === "pending_review" && (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="success"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "review_application",
                                applicationId: a.id,
                                decision: "approve",
                              })
                            }
                          >
                            Approve &amp; Allocate
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "review_application",
                                applicationId: a.id,
                                decision: "reject",
                                reason: "Compliance review declined",
                              })
                            }
                          >
                            Reject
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

      <Card>
        <CardHeader>
          <CardTitle>Active Positions &amp; Funded Distributions</CardTitle>
          <CardDescription>
            Distributions strictly debit the verified external Yield Funding Pool.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {positions.length === 0 ? (
            <p className="text-sm text-muted">No positions active.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Principal</TableHead>
                  <TableHead>Paid</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Post Distribution / Mature</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.map((pos) => (
                  <TableRow key={pos.id}>
                    <TableCell className="text-xs font-medium text-heading">{pos.user_email}</TableCell>
                    <TableCell className="text-xs">{pos.product_name}</TableCell>
                    <TableCell className="font-mono-tabular text-xs">
                      {formatUsdt(pos.principal_amount)} USDT
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(pos.total_distributions_paid)} USDT
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={pos.status} />
                    </TableCell>
                    <TableCell>
                      {pos.status === "active" && (
                        <div className="flex flex-wrap gap-1.5">
                          <Input
                            className="h-7 w-24 text-xs"
                            placeholder="Amount"
                            value={distAmountMap[pos.id] ?? ""}
                            onChange={(e) =>
                              setDistAmountMap((p) => ({ ...p, [pos.id]: e.target.value }))
                            }
                          />
                          <Input
                            className="h-7 w-36 text-xs"
                            placeholder="Funding Source Ref"
                            value={distRefMap[pos.id] ?? ""}
                            onChange={(e) =>
                              setDistRefMap((p) => ({ ...p, [pos.id]: e.target.value }))
                            }
                          />
                          <Button
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "post_distribution",
                                positionId: pos.id,
                                amount: distAmountMap[pos.id] || "1.00",
                                fundingSourceReference:
                                  distRefMap[pos.id] || "EXT-REV-AUDIT-01",
                              })
                            }
                          >
                            Post Dist
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "mature_position",
                                positionId: pos.id,
                              })
                            }
                          >
                            Mature Principal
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
