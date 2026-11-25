"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate } from "@/lib/utils";

interface MeUser {
  userId: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  countryCode: string;
  kycStatus: string;
  mfaEnabled: boolean;
  emailVerified: boolean;
  referralCode: string;
  referralUrl: string;
  notificationPreferences: Record<string, boolean>;
}

export default function ProfileSettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<MeUser | null>(null);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [sessionsData, setSessionsData] = useState<{
    currentSessionId: string;
    sessions: Array<{
      id: string;
      device_label: string;
      ip_address: string | null;
      is_active: boolean;
      last_active_at: string;
    }>;
    loginHistory: Array<{
      id: string;
      success: boolean;
      failure_reason: string | null;
      ip_address: string | null;
      created_at: string;
    }>;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadAll() {
    const [meRes, sessRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/auth/sessions"),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
      setEmail(me.user.email ?? "");
      setFullName(me.user.fullName);
      setPhoneNumber(me.user.phoneNumber ?? "");
      setPrefs(me.user.notificationPreferences ?? {});
    }
    if (sessRes.ok) {
      setSessionsData(await sessRes.json());
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/auth/sessions"),
    ]).then(async ([meRes, sessRes]) => {
      if (!active) return;
      if (meRes.ok) {
        const me = await meRes.json();
        setUser(me.user);
        setEmail(me.user.email ?? "");
        setFullName(me.user.fullName);
        setPhoneNumber(me.user.phoneNumber ?? "");
        setPrefs(me.user.notificationPreferences ?? {});
      }
      if (sessRes.ok) {
        setSessionsData(await sessRes.json());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          fullName,
          phoneNumber,
          notificationPreferences: {
            email_security: prefs.email_security !== false,
            email_deposits: prefs.email_deposits !== false,
            email_withdrawals: prefs.email_withdrawals !== false,
            email_distributions: prefs.email_distributions !== false,
            in_app_all: prefs.in_app_all !== false,
          },
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Update failed.");
      } else {
        const data = await res.json();
        setNotice(
          data.emailChanged
            ? `Email updated to ${data.email} and profile settings saved.`
            : "Profile and notification preferences updated."
        );
        await loadAll();
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Password change failed.");
    else {
      setNotice("Password updated and all other active sessions signed out.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await loadAll();
    }
  }

  async function revokeSession(sessionId: string) {
    await fetch("/api/auth/sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Profile &amp; Account Security</h1>
        <p className="text-sm text-muted">
          Manage personal details, password, active sessions, and notification preferences.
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

      <Tabs defaultValue="profile">
        <TabsList className="flex-wrap">
          <TabsTrigger value="profile">Personal &amp; Preferences</TabsTrigger>
          <TabsTrigger value="security">Password</TabsTrigger>
          <TabsTrigger value="sessions">Sessions &amp; Logins</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information &amp; Notifications</CardTitle>
              <CardDescription>
                User ID: <span className="font-mono-tabular">{user?.userId}</span> · Country:{" "}
                {user?.countryCode}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-5 max-w-xl">
                <div className="space-y-1.5">
                  <Label>Email Address</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                  <p className="text-[11px] text-muted">
                    Used for signing in, withdrawal OTP codes, and account notifications.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Full Name</Label>
                    <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Phone Number</Label>
                    <Input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-hairline bg-subtle/60 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-heading">
                    Notification Channels
                  </p>
                  {[
                    ["email_deposits", "Deposit confirmations via email"],
                    ["email_withdrawals", "Withdrawal status updates via email"],
                    ["email_distributions", "Distribution postings via email"],
                    ["email_security", "Security & login alerts (mandatory)"],
                  ].map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between text-xs">
                      <span className="text-body">{label}</span>
                      <Switch
                        checked={prefs[key!] !== false}
                        disabled={key === "email_security"}
                        onCheckedChange={(val) =>
                          setPrefs((prev) => ({ ...prev, [key!]: val }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <Button type="submit" disabled={loading}>
                  Save Profile Settings
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="max-w-xl">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" /> Change Password
              </CardTitle>
              <CardDescription>
                Updating your password automatically signs out all other active sessions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Current Password</Label>
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>New Password</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Confirm New Password</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit">Update Password</Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Active &amp; Recent Sessions</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Device</TableHead>
                    <TableHead>IP Address</TableHead>
                    <TableHead>Last Active</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessionsData?.sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="text-xs font-medium text-heading">
                        {s.device_label}
                        {s.id === sessionsData.currentSessionId && (
                          <span className="ml-2 font-semibold text-[#166534] dark:text-[#b8f22c]">(Current)</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {s.ip_address ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(s.last_active_at)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={s.is_active ? "active" : "closed"} />
                      </TableCell>
                      <TableCell>
                        {s.is_active && s.id !== sessionsData.currentSessionId && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => revokeSession(s.id)}
                          >
                            Revoke
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Login Security History</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Outcome</TableHead>
                    <TableHead>IP Address</TableHead>
                    <TableHead>Notes</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessionsData?.loginHistory.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell>
                        <StatusBadge status={h.success ? "verified" : "failed"} />
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {h.ip_address ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {h.failure_reason ?? "Authenticated"}
                      </TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(h.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
