"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Pencil,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUsdt } from "@/lib/math/decimal";

interface AdminUserRow {
  id: string;
  member_id: string;
  email: string;
  status: string;
  email_verified: boolean;
  mfa_enabled: boolean;
  full_name: string;
  phone_number: string;
  country_code: string;
  kyc_status: string;
  available_balance: string;
  invested_balance: string;
  roi_balance: string;
  referral_balance: string;
  roles: string[];
  created_at: string;
}

type UserFilter = "real" | "funded" | "all" | "spam";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<UserFilter>("real");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalMatching, setTotalMatching] = useState(0);
  const [counts, setCounts] = useState({ all: 0, real: 0, funded: 0, spam: 0 });
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [roleChoice, setRoleChoice] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit User ID & Profile Modal
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [editForm, setEditForm] = useState({
    memberId: "",
    fullName: "",
    email: "",
    phoneNumber: "",
    countryCode: "US",
    emailVerified: true,
    reason: "",
  });

  // Add / Remove Funds Modal
  const [fundsUser, setFundsUser] = useState<AdminUserRow | null>(null);
  const [fundsForm, setFundsForm] = useState({
    walletType: "roi" as "available" | "roi" | "referral",
    operation: "add" as "add" | "remove",
    amount: "",
    reason: "",
    triggerReferralCommission: true,
  });

  const load = useCallback(async (q: string, f: UserFilter, p: number) => {
    const params = new URLSearchParams({
      q,
      filter: f,
      page: String(p),
      pageSize: "50",
    });
    const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users ?? []);
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (data.counts) setCounts(data.counts);
      if (data.pagination) {
        setTotalPages(data.pagination.totalPages ?? 1);
        setTotalMatching(data.pagination.totalMatching ?? (data.users?.length ?? 0));
      }
    } else {
      const err = await res.json().catch(() => ({}));
      setError(err.error || "Unable to load users.");
    }
  }, []);

  useEffect(() => {
    void load(query, filter, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, page, load]);

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed.");
        return false;
      }
      setNotice(data.message || "User action completed and logged.");
      await load(query, filter, page);
      return true;
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(u: AdminUserRow) {
    setEditUser(u);
    setEditForm({
      memberId: u.member_id,
      fullName: u.full_name,
      email: u.email,
      phoneNumber: u.phone_number,
      countryCode: u.country_code,
      emailVerified: u.email_verified,
      reason: "",
    });
  }

  function openFundsModal(u: AdminUserRow) {
    setFundsUser(u);
    setFundsForm({
      walletType: "roi",
      operation: "add",
      amount: "",
      reason: "",
      triggerReferralCommission: true,
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    const ok = await runAction({
      action: "edit_user",
      userId: editUser.id,
      memberId: editForm.memberId.trim(),
      fullName: editForm.fullName.trim(),
      email: editForm.email.trim(),
      phoneNumber: editForm.phoneNumber.trim(),
      countryCode: editForm.countryCode.trim().toUpperCase(),
      emailVerified: editForm.emailVerified,
      reason: editForm.reason.trim() || "Super Admin edited user ID and profile.",
    });
    if (ok) setEditUser(null);
  }

  async function handleFundsSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fundsUser) return;
    const ok = await runAction({
      action: "adjust_funds",
      userId: fundsUser.id,
      walletType: fundsForm.walletType,
      operation: fundsForm.operation,
      amount: fundsForm.amount.trim(),
      reason: fundsForm.reason.trim() || "Super Admin manual wallet adjustment.",
      triggerReferralCommission:
        fundsForm.walletType === "available" && fundsForm.operation === "add"
          ? fundsForm.triggerReferralCommission
          : false,
    });
    if (ok) setFundsUser(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">User &amp; Wallet Management</h1>
          <p className="text-sm text-muted">
            Edit User IDs, add or remove funds across ROI / Referral / Main wallets, manage roles, and dispatch password resets.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            void load(query, filter, 1);
          }}
          className="flex gap-2"
        >
          <Input
            placeholder="Search User ID, email, or name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-64"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" /> Search
          </Button>
        </form>
      </div>

      {counts.spam > 0 && (
        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> {counts.spam} Automated Fake &ldquo;Enum P&rdquo;
            Bot Account{counts.spam === 1 ? "" : "s"} Hidden
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>
              Zero-balance bot/enumeration accounts (&ldquo;Enum P&rdquo;) are automatically hidden
              from the Real Accounts view so your actual clients stay visible.
            </span>
            <div className="flex flex-wrap gap-2">
              {isSuperAdmin && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Permanently delete all ${counts.spam} zero-balance 'Enum P' bot spam accounts? Real accounts and any account with deposits, balances, or admin roles will NEVER be touched.`
                      )
                    ) {
                      void runAction({ action: "purge_enum_spam" });
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Purge {counts.spam} Fake &ldquo;Enum P&rdquo;
                  Accounts
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFilter(filter === "spam" ? "real" : "spam");
                  setPage(1);
                }}
              >
                {filter === "spam" ? "Back to Real Accounts" : "Inspect Fake Accounts"}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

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
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Client &amp; Admin Directory</CardTitle>
            <CardDescription>
              Showing {users.length} of {totalMatching} matching accounts (Page {page} of{" "}
              {totalPages})
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["real", `Real Accounts (${counts.real})`],
                ["funded", `Funded (${counts.funded})`],
                ["all", `All (${counts.all})`],
                ...(counts.spam > 0 ? [["spam", `Fake Spam (${counts.spam})`]] : []),
              ] as Array<[UserFilter, string]>
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={filter === key ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => {
                  setFilter(key);
                  setPage(1);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User &amp; Editable ID</TableHead>
                <TableHead>Main &amp; Invested</TableHead>
                <TableHead>ROI &amp; Referral Wallets</TableHead>
                <TableHead>Account Status</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="default" className="font-mono-tabular text-[11px]">
                        {u.member_id}
                      </Badge>
                      <span className="text-[11px] text-muted">{u.country_code}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-heading">{u.full_name}</p>
                    <p className="text-xs text-body">{u.email}</p>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    <p className="text-heading">Main: {formatUsdt(u.available_balance)} USDT</p>
                    <p className="text-muted">Inv: {formatUsdt(u.invested_balance)} USDT</p>
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    <p className="font-medium text-emerald-700 dark:text-emerald-400">
                      ROI: {formatUsdt(u.roi_balance)} USDT
                    </p>
                    <p className="font-medium text-royal dark:text-gold">
                      Ref: {formatUsdt(u.referral_balance)} USDT
                    </p>
                  </TableCell>
                  <TableCell className="space-y-1">
                    <StatusBadge status={u.status} />
                    <p className="text-[11px] text-muted">
                      Email: {u.email_verified ? "Verified" : "Unverified"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1 mb-2">
                      {u.roles.map((r) => (
                        <Badge key={r} variant="secondary" className="text-[10px]">
                          {r}
                        </Badge>
                      ))}
                    </div>
                    <div className="flex gap-1">
                      <Select
                        className="h-7 text-[11px] w-32"
                        value={roleChoice[u.id] ?? "auditor"}
                        onChange={(e) =>
                          setRoleChoice((prev) => ({ ...prev, [u.id]: e.target.value }))
                        }
                      >
                        <option value="finance_admin">finance_admin</option>
                        <option value="compliance_officer">compliance_officer</option>
                        <option value="support_admin">support_admin</option>
                        <option value="auditor">auditor</option>
                        <option value="super_admin">super_admin</option>
                      </Select>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() =>
                          runAction({
                            action: "assign_role",
                            userId: u.id,
                            roleCode: roleChoice[u.id] ?? "auditor",
                            reason: "RBAC role assignment via Admin Console",
                          })
                        }
                      >
                        Add
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => openFundsModal(u)}
                        >
                          <Wallet className="h-3.5 w-3.5" /> Funds
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => openEditModal(u)}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit ID
                        </Button>
                      </div>
                      <div className="flex gap-1.5">
                        {u.status === "suspended" ? (
                          <Button
                            size="sm"
                            variant="success"
                            className="h-7 px-2 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "reactivate",
                                userId: u.id,
                                reason: "Compliance reactivation after review",
                              })
                            }
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Reactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 px-2 text-[11px]"
                            onClick={() =>
                              runAction({
                                action: "suspend",
                                userId: u.id,
                                reason: "Administrative compliance hold",
                              })
                            }
                          >
                            <ShieldAlert className="h-3.5 w-3.5" /> Suspend
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            runAction({
                              action: "initiate_password_reset",
                              userId: u.id,
                              reason: "Admin-initiated secure password reset link",
                            })
                          }
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Reset
                        </Button>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-hairline pt-4 text-xs text-muted">
              <span>
                Page {page} of {totalPages} · {totalMatching} accounts
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit User ID & Account Details Dialog */}
      <Dialog open={Boolean(editUser)} onOpenChange={(o) => !o && setEditUser(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit User ID &amp; Details</DialogTitle>
            <DialogDescription>
              Update the user&apos;s Member ID ({editUser?.member_id}) or contact attributes. All edits are audit-logged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>User ID (Editable Member Code)</Label>
              <Input
                value={editForm.memberId}
                onChange={(e) => setEditForm((f) => ({ ...f, memberId: e.target.value }))}
                placeholder="SV-100001"
                className="font-mono-tabular"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Full Name</Label>
                <Input
                  value={editForm.fullName}
                  onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Email Address</Label>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Phone Number</Label>
                <Input
                  value={editForm.phoneNumber}
                  onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Country (2-Letter ISO)</Label>
                <Input
                  value={editForm.countryCode}
                  maxLength={2}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, countryCode: e.target.value.toUpperCase() }))
                  }
                  required
                />
              </div>
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-hairline bg-subtle/40 px-3 py-2.5 font-medium text-heading">
              <Switch
                checked={editForm.emailVerified}
                onCheckedChange={(v) => setEditForm((f) => ({ ...f, emailVerified: v }))}
              />
              Email Verified &amp; Account Active
            </label>
            <div className="space-y-1">
              <Label>Audit Reason</Label>
              <Input
                value={editForm.reason}
                onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="Reason for edit..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditUser(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manual Funds Adjustment Dialog (Main / ROI / Referral Wallet) */}
      <Dialog open={Boolean(fundsUser)} onOpenChange={(o) => !o && setFundsUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Adjust Wallet Funds · {fundsUser?.member_id}
            </DialogTitle>
            <DialogDescription>
              {fundsUser?.full_name} ({fundsUser?.email}) — posted atomically via double-entry ledger.
            </DialogDescription>
          </DialogHeader>
          {fundsUser && (
            <form onSubmit={handleFundsSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-hairline bg-subtle/40 p-3 text-center">
                <div>
                  <span className="text-[10px] text-muted">Main Avail</span>
                  <p className="font-mono-tabular font-semibold text-heading">
                    {formatUsdt(fundsUser.available_balance)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300">
                    ROI Wallet
                  </span>
                  <p className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatUsdt(fundsUser.roi_balance)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-royal dark:text-gold">
                    Referral Wallet
                  </span>
                  <p className="font-mono-tabular font-semibold text-royal dark:text-gold">
                    {formatUsdt(fundsUser.referral_balance)}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Target Wallet</Label>
                  <Select
                    value={fundsForm.walletType}
                    onChange={(e) =>
                      setFundsForm((f) => ({
                        ...f,
                        walletType: e.target.value as "available" | "roi" | "referral",
                      }))
                    }
                  >
                    <option value="roi">ROI Wallet</option>
                    <option value="referral">Referral Wallet</option>
                    <option value="available">Main Available Wallet</option>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Operation</Label>
                  <Select
                    value={fundsForm.operation}
                    onChange={(e) =>
                      setFundsForm((f) => ({
                        ...f,
                        operation: e.target.value as "add" | "remove",
                      }))
                    }
                  >
                    <option value="add">Add Funds (+)</option>
                    <option value="remove">Remove Funds (-)</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Amount (USDT)</Label>
                <Input
                  value={fundsForm.amount}
                  onChange={(e) => setFundsForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="e.g. 50.00"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label>Audit Justification</Label>
                <Input
                  value={fundsForm.reason}
                  onChange={(e) => setFundsForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="e.g. Approved manual ROI bonus / correction"
                  required
                />
              </div>

              {fundsForm.walletType === "available" && fundsForm.operation === "add" && (
                <label className="flex items-start gap-2.5 rounded-xl border border-hairline bg-subtle/40 px-3 py-2.5">
                  <Switch
                    checked={fundsForm.triggerReferralCommission}
                    onCheckedChange={(v) =>
                      setFundsForm((f) => ({ ...f, triggerReferralCommission: v }))
                    }
                    className="mt-0.5"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-heading">
                      Credit L1–L7 Referral Commission (Manual Deposit)
                    </span>
                    <span className="block text-[11px] leading-snug text-muted">
                      Credits active L1–L7 commissions immediately to uplines who have deposited or
                      invested. Unfunded uplines permanently forfeit this commission.
                    </span>
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setFundsUser(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={fundsForm.operation === "add" ? "success" : "destructive"}
                  disabled={busy}
                >
                  {fundsForm.operation === "add" ? "Credit Funds" : "Debit Funds"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
