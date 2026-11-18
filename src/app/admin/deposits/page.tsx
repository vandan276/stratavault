"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { formatUtcDate, truncateMiddle } from "@/lib/utils";
import { formatUsdt } from "@/lib/math/decimal";

interface AdminDepositRow {
  id: string;
  user_email: string;
  network: string;
  expected_amount: string | null;
  received_amount: string | null;
  tx_hash: string | null;
  confirmations: number;
  required_confirmations: number;
  status: string;
  discrepancy_type: string;
  review_notes: string | null;
  created_at: string;
}

export default function AdminDepositsPage() {
  const [deposits, setDeposits] = useState<AdminDepositRow[]>([]);
  const [network, setNetwork] = useState("");
  const [txHash, setTxHash] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch(
      `/api/admin/deposits?network=${encodeURIComponent(network)}&txHash=${encodeURIComponent(txHash)}`
    );
    if (res.ok) {
      const data = await res.json();
      setDeposits(data.deposits);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/deposits").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setDeposits(data.deposits);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function resolveReview(
    depositId: string,
    decision: "credit_verified_amount" | "mark_failed"
  ) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/deposits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        depositId,
        decision,
        notes:
          decision === "credit_verified_amount"
            ? "Compliance reviewed discrepancy and credited verified on-chain amount."
            : "Marked failed after on-chain and discrepancy verification.",
      }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Unable to resolve deposit.");
    else {
      setNotice(`Deposit updated to ${data.status}.`);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Deposit Management</h1>
          <p className="text-sm text-muted">
            Monitor BEP20 &amp; TRC20 deposits, track confirmations, and resolve discrepancy reviews.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="flex flex-wrap gap-2"
        >
          <Select
            className="w-32"
            value={network}
            onChange={(e) => setNetwork(e.target.value)}
          >
            <option value="">All Chains</option>
            <option value="BEP20">BEP20</option>
            <option value="TRC20">TRC20</option>
          </Select>
          <Input
            className="w-56"
            placeholder="Search tx hash..."
            value={txHash}
            onChange={(e) => setTxHash(e.target.value)}
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" /> Filter
          </Button>
        </form>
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
          <CardTitle>Deposit Ledger Monitor</CardTitle>
          <CardDescription>{deposits.length} records</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Network</TableHead>
                <TableHead>Verified Amount</TableHead>
                <TableHead>Tx Hash</TableHead>
                <TableHead>Confirmations</TableHead>
                <TableHead>Discrepancy</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Review Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deposits.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="text-xs">
                    <p className="font-medium text-heading">{d.user_email}</p>
                    <p className="text-[11px] text-muted">{formatUtcDate(d.created_at)}</p>
                  </TableCell>
                  <TableCell className="text-xs font-medium text-heading">{d.network}</TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {d.received_amount ? `${formatUsdt(d.received_amount)} USDT` : "Pending"}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {d.tx_hash ? truncateMiddle(d.tx_hash, 8, 8) : "—"}
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    {d.confirmations}/{d.required_confirmations}
                  </TableCell>
                  <TableCell className="text-xs capitalize text-body">
                    {d.discrepancy_type.replace(/_/g, " ")}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={d.status} />
                  </TableCell>
                  <TableCell>
                    {d.status === "Under Review" && (
                      <div className="flex gap-1.5">
                        {d.received_amount && Number(d.received_amount) > 0 && (
                          <Button
                            size="sm"
                            variant="success"
                            className="h-7 text-[11px]"
                            onClick={() => resolveReview(d.id, "credit_verified_amount")}
                          >
                            Credit Verified
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7 text-[11px]"
                          onClick={() => resolveReview(d.id, "mark_failed")}
                        >
                          Mark Failed
                        </Button>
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
