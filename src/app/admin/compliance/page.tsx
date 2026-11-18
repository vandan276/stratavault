"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Eye, ShieldCheck } from "lucide-react";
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

interface KycRow {
  id: string;
  user_email: string;
  full_name: string;
  country_code: string;
  document_type: string;
  document_country: string;
  document_number_last4: string;
  sanctions_screening_status: string;
  status: string;
  created_at: string;
}

interface AlertRow {
  id: string;
  user_email: string | null;
  alert_type: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  sar_reference: string | null;
  created_at: string;
}

export default function AdminCompliancePage() {
  const [kycRows, setKycRows] = useState<KycRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [sarMap, setSarMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/compliance");
    if (res.ok) {
      const data = await res.json();
      setKycRows(data.kycSubmissions);
      setAlerts(data.complianceAlerts);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/compliance").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setKycRows(data.kycSubmissions);
        setAlerts(data.complianceAlerts);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function act(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Compliance action failed.");
    else {
      setNotice("Compliance decision recorded and logged.");
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">KYC &amp; AML Compliance Console</h1>
        <p className="text-sm text-muted">
          Review encrypted identity submissions, inspect sanctions flags, and escalate AML alerts to SAR records.
        </p>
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
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" /> KYC Verification Queue
          </CardTitle>
          <CardDescription>Document views are logged to the immutable audit trail</CardDescription>
        </CardHeader>
        <CardContent>
          {kycRows.length === 0 ? (
            <p className="text-sm text-muted">No KYC submissions found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Applicant</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Sanctions</TableHead>
                  <TableHead>Files</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Review</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {kycRows.map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-heading">{k.full_name}</p>
                      <p className="text-muted">{k.user_email}</p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <p className="capitalize">{k.document_type.replace(/_/g, " ")}</p>
                      <p className="font-mono-tabular text-muted">
                        {k.document_country} · ••••{k.document_number_last4}
                      </p>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={k.sanctions_screening_status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1.5">
                        <a
                          href={`/api/admin/kyc/document/${k.id}?kind=front`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-subtle/80 dark:text-blue-300"
                        >
                          <Eye className="h-3 w-3" /> Front
                        </a>
                        <a
                          href={`/api/admin/kyc/document/${k.id}?kind=selfie`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-subtle/80 dark:text-blue-300"
                        >
                          <Eye className="h-3 w-3" /> Selfie
                        </a>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={k.status} />
                    </TableCell>
                    <TableCell>
                      {(k.status === "pending" || k.status === "under_review") && (
                        <div className="space-y-1.5">
                          <Input
                            className="h-7 w-40 text-xs"
                            placeholder="Note / rejection reason"
                            value={reasonMap[k.id] ?? ""}
                            onChange={(e) =>
                              setReasonMap((p) => ({ ...p, [k.id]: e.target.value }))
                            }
                          />
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="success"
                              className="h-7 text-[11px]"
                              onClick={() =>
                                act({
                                  action: "review_kyc",
                                  kycId: k.id,
                                  decision: "approved",
                                })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 text-[11px]"
                              onClick={() =>
                                act({
                                  action: "review_kyc",
                                  kycId: k.id,
                                  decision: "rejected",
                                  reason:
                                    reasonMap[k.id] || "Document verification discrepancy",
                                })
                              }
                            >
                              Reject
                            </Button>
                          </div>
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
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" /> AML &amp; Risk Monitoring Alerts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {alerts.length === 0 ? (
            <p className="text-sm text-muted">No compliance alerts logged.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Alert</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Case Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs max-w-sm">
                      <p className="font-medium text-heading">{a.title}</p>
                      <p className="text-body">{a.description}</p>
                      <p className="text-[11px] text-muted">{formatUtcDate(a.created_at)}</p>
                    </TableCell>
                    <TableCell className="text-xs text-body">
                      {a.user_email ?? "N/A"}
                    </TableCell>
                    <TableCell className="text-xs uppercase font-semibold text-amber-700 dark:text-amber-300">
                      {a.severity}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={a.status} />
                      {a.sar_reference && (
                        <p className="font-mono-tabular mt-1 text-[10px] text-red-700 dark:text-red-300">
                          SAR: {a.sar_reference}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1.5">
                        <Input
                          className="h-7 w-40 text-xs"
                          placeholder="SAR ref / resolution note"
                          value={sarMap[a.id] ?? ""}
                          onChange={(e) =>
                            setSarMap((p) => ({ ...p, [a.id]: e.target.value }))
                          }
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              act({
                                action: "update_alert",
                                alertId: a.id,
                                status: "resolved_clear",
                                resolutionNotes: sarMap[a.id] || "Cleared after compliance review",
                              })
                            }
                          >
                            Clear
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              act({
                                action: "update_alert",
                                alertId: a.id,
                                status: "escalated_sar",
                                sarReference: sarMap[a.id] || `SAR-${Date.now()}`,
                                resolutionNotes: "Escalated for formal SAR filing",
                              })
                            }
                          >
                            Escalate SAR
                          </Button>
                        </div>
                      </div>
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
