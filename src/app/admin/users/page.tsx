"use client";

import { useEffect, useState } from "react";
import { KeyRound, Search, ShieldAlert, UserCheck } from "lucide-react";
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
import { formatUsdt } from "@/lib/math/decimal";

interface AdminUserRow {
  id: string;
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
  roles: string[];
  created_at: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState("");
  const [roleChoice, setRoleChoice] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(q = "") {
    const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users);
    } else {
      const err = await res.json().catch(() => ({}));
      setError(err.error || "Unable to load users.");
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/users").then(async (res) => {
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users);
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || "Unable to load users.");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function runAction(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Action failed.");
    else {
      setNotice(data.message || "User action completed and logged.");
      await load(query);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">User &amp; RBAC Management</h1>
          <p className="text-sm text-muted">
            Search users, manage suspension status, dispatch secure password reset links, and assign roles. Passwords are never exposed.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load(query);
          }}
          className="flex gap-2"
        >
          <Input
            placeholder="Search ID, email, or name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-64"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Search className="h-4 w-4" /> Search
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
          <CardTitle>Client &amp; Admin Directory</CardTitle>
          <CardDescription>{users.length} accounts shown</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Country / KYC</TableHead>
                <TableHead>Balances (USDT)</TableHead>
                <TableHead>Status / 2FA</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <p className="text-xs font-semibold text-heading">{u.full_name}</p>
                    <p className="text-xs text-body">{u.email}</p>
                    <p className="font-mono-tabular text-[10px] text-muted">{u.id}</p>
                  </TableCell>
                  <TableCell className="space-y-1">
                    <p className="text-xs text-body">{u.country_code}</p>
                    <StatusBadge status={u.kyc_status} />
                  </TableCell>
                  <TableCell className="font-mono-tabular text-xs">
                    <p className="text-heading">Avail: {formatUsdt(u.available_balance)}</p>
                    <p className="text-muted">Inv: {formatUsdt(u.invested_balance)}</p>
                  </TableCell>
                  <TableCell className="space-y-1">
                    <StatusBadge status={u.status} />
                    <p className="text-[11px] text-muted">
                      MFA: {u.mfa_enabled ? "On" : "Off"}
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
                        className="h-7 text-[11px] w-36"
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
                      {u.status === "suspended" ? (
                        <Button
                          size="sm"
                          variant="success"
                          className="h-7 text-[11px]"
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
                          className="h-7 text-[11px]"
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
                        className="h-7 text-[11px]"
                        onClick={() =>
                          runAction({
                            action: "initiate_password_reset",
                            userId: u.id,
                            reason: "Admin-initiated secure password reset link",
                          })
                        }
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Send Reset Link
                      </Button>
                    </div>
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
