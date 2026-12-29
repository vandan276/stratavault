"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { formatUsdt } from "@/lib/math/decimal";
import type {
  PayoutFilter,
  PayoutSort,
  UserInterestEntry,
  UserPayoutRow,
  UserPayoutTotals,
  UserWithdrawalEntry,
} from "@/lib/reports/user-payouts";

interface ListResponse {
  rows: UserPayoutRow[];
  totals: UserPayoutTotals;
  totalPages: number;
}

interface HistoryResponse {
  withdrawals: UserWithdrawalEntry[];
  interest: UserInterestEntry[];
  limit: number;
}

const FILTERS: [PayoutFilter, string][] = [
  ["all", "All"],
  ["withdrawn", "Has withdrawn"],
  ["pending", "Withdrawal pending"],
  ["interest", "Received interest"],
];

const WALLET_LABELS: Record<string, string> = {
  roi: "Interest",
  referral: "Referral",
  available: "Main",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Unable to load user payouts.");
  return data as T;
}

export default function AdminUserPayoutsPage() {
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PayoutFilter>("all");
  const [sort, setSort] = useState<PayoutSort>("withdrawn");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UserPayoutRow | null>(null);

  const listParams = new URLSearchParams({ q: query, filter, sort }).toString();

  useEffect(() => {
    const ctrl = new AbortController();
    fetchJson<ListResponse>(`/api/admin/user-payouts?${listParams}&page=${page}`, ctrl.signal)
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => ctrl.abort();
  }, [listParams, page]);

  const totals = data?.totals;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">User Payouts</h1>
          <p className="text-sm text-muted">
            How much each user has withdrawn and how much interest they have received.
          </p>
        </div>
        <Button size="sm" variant="secondary" asChild>
          <a href={`/api/admin/user-payouts?${listParams}&format=csv`}>
            <Download className="h-4 w-4" /> Download CSV
          </a>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Users in this list", totals ? String(totals.users) : null],
          ["Total interest received", totals ? `${formatUsdt(totals.interest)} USDT` : null],
          ["Total withdrawn", totals ? `${formatUsdt(totals.withdrawn)} USDT` : null],
          ["Withdrawals pending", totals ? `${formatUsdt(totals.pending)} USDT` : null],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent className="p-4 sm:p-5">
              <p className="text-xs text-muted">{label}</p>
              <p className="mt-1 font-mono-tabular text-base font-semibold text-heading sm:text-lg">
                {value ?? "—"}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="gap-4">
          <div>
            <CardTitle>Users</CardTitle>
            <CardDescription>
              Withdrawn counts completed withdrawals only. Interest is plan interest credited, not
              including reversed payments or manual wallet adjustments.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form
              className="flex w-full gap-2 sm:w-auto"
              onSubmit={(e) => {
                e.preventDefault();
                setQuery(searchText.trim());
                setPage(1);
              }}
            >
              <Input
                aria-label="Search users"
                placeholder="User ID, email or name"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="sm:w-64"
              />
              <Button type="submit" size="sm" variant="secondary">
                <Search className="h-4 w-4" /> Search
              </Button>
            </form>
            {FILTERS.map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={filter === key ? "default" : "outline"}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                  setPage(1);
                }}
              >
                {label}
              </Button>
            ))}
            <Select
              aria-label="Sort users"
              className="w-52 sm:ml-auto"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as PayoutSort);
                setPage(1);
              }}
            >
              <option value="withdrawn">Most withdrawn</option>
              <option value="interest">Most interest</option>
              <option value="pending">Most pending</option>
              <option value="recent">Latest withdrawal</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead className="text-right">Invested now</TableHead>
                <TableHead className="text-right">Interest received</TableHead>
                <TableHead className="text-right">Withdrawn</TableHead>
                <TableHead className="text-right">Pending</TableHead>
                <TableHead>Last withdrawal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.rows.map((r) => (
                <TableRow key={r.user_id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge variant="default" className="font-mono-tabular text-[11px]">
                        {r.member_id}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        aria-label={`View payout history for ${r.member_id}`}
                        onClick={() => setSelected(r)}
                      >
                        History
                      </Button>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-heading">{r.full_name}</p>
                    <p className="break-all text-xs text-body">{r.email}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono-tabular">
                    {formatUsdt(r.invested)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono-tabular">
                    <p className="font-semibold text-heading">{formatUsdt(r.interest)}</p>
                    <p className="whitespace-nowrap text-xs text-muted">
                      {r.interest_payments} payment{r.interest_payments === 1 ? "" : "s"}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono-tabular">
                    <p className="font-semibold text-heading">{formatUsdt(r.withdrawn)}</p>
                    <p className="whitespace-nowrap text-xs text-muted">
                      {r.withdrawal_count} withdrawal{r.withdrawal_count === 1 ? "" : "s"}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono-tabular">
                    {formatUsdt(r.pending)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDate(r.last_withdrawal_at)}
                  </TableCell>
                </TableRow>
              ))}
              {(!data || data.rows.length === 0) && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted">
                    {data
                      ? "No users match this search or filter."
                      : error
                      ? "Could not load users."
                      : "Loading users…"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-muted">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft className="h-4 w-4" /> Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        {selected && <HistoryDialog key={selected.user_id} user={selected} />}
      </Dialog>
    </div>
  );
}

function HistoryDialog({ user }: { user: UserPayoutRow }) {
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchJson<HistoryResponse>(`/api/admin/user-payouts?userId=${user.user_id}`, ctrl.signal)
      .then(setHistory)
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => ctrl.abort();
  }, [user.user_id]);

  return (
    <DialogContent className="max-h-[90vh] max-w-3xl grid-cols-1 overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{user.full_name || user.member_id}</DialogTitle>
        <DialogDescription>
          {user.member_id} · {user.email}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/60 p-4 text-xs sm:grid-cols-3">
        {[
          ["Interest received", user.interest],
          ["Interest wallet balance", user.roi_balance],
          ["Pending withdrawals", user.pending],
          ["Withdrawn from interest", user.withdrawn_interest],
          ["Withdrawn from referral", user.withdrawn_referral],
          ["Withdrawn from main wallet", user.withdrawn_main],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="mt-0.5 font-mono-tabular text-sm font-semibold text-heading">
              {formatUsdt(value ?? "0")} USDT
            </dd>
          </div>
        ))}
      </dl>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!history && !error && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
        </p>
      )}

      {history && (
        <>
          <section className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold text-heading">Withdrawals</h3>
            {history.withdrawals.length === 0 ? (
              <p className="text-sm text-muted">No withdrawal requests.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Requested</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Fee</TableHead>
                    <TableHead>From</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sent to</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.withdrawals.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDate(w.created_at)}</TableCell>
                      <TableCell className="text-right font-mono-tabular">{formatUsdt(w.amount)}</TableCell>
                      <TableCell className="text-right font-mono-tabular">{formatUsdt(w.fee_amount)}</TableCell>
                      <TableCell className="text-xs">
                        {WALLET_LABELS[w.source_wallet] ?? w.source_wallet}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={w.status} />
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap font-mono-tabular text-xs"
                        title={w.tx_hash ? `${w.destination_address}\nTx: ${w.tx_hash}` : w.destination_address}
                      >
                        {w.destination_address.slice(0, 6)}…{w.destination_address.slice(-4)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>

          <section className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold text-heading">Interest payments</h3>
            {history.interest.length === 0 ? (
              <p className="text-sm text-muted">No interest received.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Credited</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Day</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.interest.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDate(i.posted_at)}</TableCell>
                      <TableCell className="text-xs">{i.product_name}</TableCell>
                      <TableCell className="font-mono-tabular text-xs">{i.period_number ?? "—"}</TableCell>
                      <TableCell className="text-right font-mono-tabular">
                        {formatUsdt(i.amount)}
                        {i.reversed && <p className="text-xs text-muted">Reversed, not counted</p>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>

          {(history.withdrawals.length === history.limit ||
            history.interest.length === history.limit) && (
            <p className="text-xs text-muted">
              Only the latest {history.limit} entries of each type are listed. The totals above
              include everything.
            </p>
          )}
        </>
      )}
    </DialogContent>
  );
}
