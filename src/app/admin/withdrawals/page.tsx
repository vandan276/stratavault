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
import { formatUtcDate, truncateMiddle } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";

interface AdminWithdrawalRow {
  id: string;
  user_email: string;
  kyc_status: string;
  network: string;
  amount: string;
  fee_amount: string;
  net_amount: string;
  destination_address: string;
  sanctions_check_status: string;
  risk_score: number;
  status: string;
  tx_hash: string | null;
  created_at: string;
}

export default function AdminWithdrawalsPage() {
  const [rows, setRows] = useState<AdminWithdrawalRow[]>([]);
  const [settleHash, setSettleHash] = useState<Record<string, string>>({});
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/withdrawals");
    if (res.ok) {
      const data = await res.json();
      setRows(data.withdrawals);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/withdrawals").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setRows(data.withdrawals);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function act(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/withdrawals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Action failed.");
    else {
      setNotice(`Withdrawal ${data.withdrawalId.slice(0, 8)} updated to ${data.status}.`);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Withdrawal Management</h1>
          <p className="text-sm text-muted">
            Compliance approval queue, risk scores, sanctions verification, and payout settlement.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" asChild>
            <a href="/api/admin/reports?kind=withdrawals&format=csv">
              <Download className="h-4 w-4" /> Export CSV
            </a>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <a href="/api/admin/reports?kind=withdrawals&format=xlsx">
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
          <CardTitle>Withdrawal Approval &amp; Settlement Queue</CardTitle>
          <CardDescription>{rows.length} requests</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Net / Gross</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead>Risk / Sanctions</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Governance Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="text-xs">
                    <p className="font-medium text-heading">{w.user_email}</p>
                    <p className="text-[11px] text-muted">
                      KYC: {w.kyc_status} · {formatUtcDate(w.created_at)}
                    </p>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    <p className="font-medium text-heading">{formatUsdt(w.net_amount)} USDT</p>
                    <p className="text-muted">
                      Gross {formatUsdt(w.amount)} (Fee {formatUsdt(w.fee_amount)})
                    </p>
                  </TableCell>
                  <TableCell className="text-xs">
                    <p className="font-semibold text-blue-700 dark:text-blue-300">{w.network}</p>
                    <p className="font-mono-tabular text-body">
                      {truncateMiddle(w.destination_address, 8, 6)}
                    </p>
                  </TableCell>
                  <TableCell className="text-xs space-y-1">
                    <p>Score: {w.risk_score}/100</p>
                    <StatusBadge status={w.sanctions_check_status} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={w.status} />
                    {w.tx_hash && (
                      <p className="font-mono-tabular mt-1 text-[10px] text-muted">
                        {truncateMiddle(w.tx_hash, 6, 6)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    {(w.status === "Pending" || w.status === "Under Review") && (
                      <div className="space-y-1.5">
                        <Input
                          className="h-7 text-xs w-44"
                          placeholder="Review note / reason"
                          value={reasonMap[w.id] ?? ""}
                          onChange={(e) =>
                            setReasonMap((prev) => ({ ...prev, [w.id]: e.target.value }))
                          }
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="success"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              act({
                                action: "approve",
                                withdrawalId: w.id,
                                reason: reasonMap[w.id] || "Compliance and sanctions cleared",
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
                                action: "reject",
                                withdrawalId: w.id,
                                reason: reasonMap[w.id] || "Rejected during compliance check",
                              })
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    )}
                    {w.status === "Approved" && (
                      <div className="space-y-1.5">
                        <Input
                          className="h-7 text-xs w-48"
                          placeholder="Verified on-chain tx hash"
                          value={settleHash[w.id] ?? ""}
                          onChange={(e) =>
                            setSettleHash((prev) => ({ ...prev, [w.id]: e.target.value }))
                          }
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              act({
                                action: "settle",
                                withdrawalId: w.id,
                                mode: "manual_verified_hash",
                                txHash: settleHash[w.id] ?? "",
                              })
                            }
                          >
                            Record Settled Tx
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              act({
                                action: "settle",
                                withdrawalId: w.id,
                                mode: "external_kms",
                              })
                            }
                          >
                            KMS Payout
                          </Button>
                        </div>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
