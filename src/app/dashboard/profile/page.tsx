"use client";

import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Smartphone, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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
  const [user, setUser] = useState<MeUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});

  const [kycSubmissions, setKycSubmissions] = useState<
    Array<{
      id: string;
      submission_number: number;
      document_type: string;
      document_country: string;
      document_number_last4: string;
      status: string;
      rejection_reason: string | null;
      created_at: string;
    }>
  >([]);
  const [docType, setDocType] = useState("passport");
  const [docCountry, setDocCountry] = useState("US");
  const [docNumber, setDocNumber] = useState("");
  const [dob, setDob] = useState("");
  const [address, setAddress] = useState("");
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [poaFile, setPoaFile] = useState<File | null>(null);

  const [mfaEnrollment, setMfaEnrollment] = useState<{
    qrCodeDataUrl: string;
    secretBase32: string;
    backupCodes: string[];
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState("");
  const [disablePw, setDisablePw] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [sessionsData, setSessionsData] = useState<{
    currentSessionId: string;
    sessions: Array<{
      id: string;
      device_label: string;
      ip_address: string | null;
      mfa_verified: boolean;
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
    const [meRes, kycRes, sessRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/kyc"),
      fetch("/api/auth/sessions"),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
      setFullName(me.user.fullName);
      setPhoneNumber(me.user.phoneNumber ?? "");
      setPrefs(me.user.notificationPreferences ?? {});
    }
    if (kycRes.ok) {
      const kyc = await kycRes.json();
      setKycSubmissions(kyc.submissions);
    }
    if (sessRes.ok) {
      setSessionsData(await sessRes.json());
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/kyc"),
      fetch("/api/auth/sessions"),
    ]).then(async ([meRes, kycRes, sessRes]) => {
      if (!active) return;
      if (meRes.ok) {
        const me = await meRes.json();
        setUser(me.user);
        setFullName(me.user.fullName);
        setPhoneNumber(me.user.phoneNumber ?? "");
        setPrefs(me.user.notificationPreferences ?? {});
      }
      if (kycRes.ok) {
        const kyc = await kycRes.json();
        setKycSubmissions(kyc.submissions);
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
        setNotice("Profile and notification preferences updated.");
        await loadAll();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleKycSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!frontFile || !selfieFile) {
      setError("Front ID and selfie verification files are required.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.set("documentType", docType);
      fd.set("documentCountry", docCountry);
      fd.set("documentNumber", docNumber);
      fd.set("dateOfBirth", dob);
      fd.set("residentialAddress", address);
      fd.set("frontDocument", frontFile);
      fd.set("selfieDocument", selfieFile);
      if (backFile) fd.set("backDocument", backFile);
      if (poaFile) fd.set("proofOfAddress", poaFile);

      const res = await fetch("/api/kyc", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "KYC upload failed.");
      } else {
        setNotice("Encrypted KYC package submitted for Compliance Officer review.");
        setDocNumber("");
        setAddress("");
        await loadAll();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleStartMfa() {
    setError(null);
    const res = await fetch("/api/auth/mfa/setup", { method: "POST" });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Failed to initialize 2FA.");
    else setMfaEnrollment(data);
  }

  async function handleVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/mfa/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: mfaVerifyCode }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Verification failed.");
    else {
      setNotice("Two-factor authentication enabled.");
      setMfaEnrollment(null);
      setMfaVerifyCode("");
      await loadAll();
    }
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/mfa/disable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: disablePw, code: disableCode }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Unable to disable 2FA.");
    else {
      setNotice("Two-factor authentication disabled.");
      setDisablePw("");
      setDisableCode("");
      await loadAll();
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
        <h1 className="font-display text-2xl font-bold text-heading">Profile, KYC &amp; Account Security</h1>
        <p className="text-sm text-muted">
          Manage identity verification, TOTP two-factor authentication, active sessions, and notification preferences.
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
          <TabsTrigger value="kyc">KYC Verification</TabsTrigger>
          <TabsTrigger value="security">2FA &amp; Password</TabsTrigger>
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
                  <Input value={user?.email ?? ""} disabled />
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

        <TabsContent value="kyc" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Submit KYC Identity Verification</CardTitle>
                  <CardDescription>
                    Documents are encrypted with AES-256-GCM before storage.
                  </CardDescription>
                </div>
                {user && <StatusBadge status={user.kycStatus} />}
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleKycSubmit} className="space-y-4 max-w-2xl">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Document Type</Label>
                    <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                      <option value="passport">Passport</option>
                      <option value="national_id">National ID</option>
                      <option value="drivers_license">Driver&apos;s License</option>
                      <option value="residence_permit">Residence Permit</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Issuing Country (2-Letter ISO)</Label>
                    <Input
                      value={docCountry}
                      onChange={(e) => setDocCountry(e.target.value.toUpperCase())}
                      maxLength={2}
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Document Number</Label>
                    <Input
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Date of Birth</Label>
                    <Input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Residential Address</Label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Front Document (JPEG/PNG/PDF, max 8MB)</Label>
                    <Input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      onChange={(e) => setFrontFile(e.target.files?.[0] ?? null)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Back Document (Optional)</Label>
                    <Input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      onChange={(e) => setBackFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Selfie with ID</Label>
                    <Input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      onChange={(e) => setSelfieFile(e.target.files?.[0] ?? null)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Proof of Address (Optional)</Label>
                    <Input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      onChange={(e) => setPoaFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                </div>

                <Button type="submit" disabled={loading}>
                  <Upload className="h-4 w-4" /> Submit Encrypted KYC Package
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>KYC Submission History</CardTitle>
            </CardHeader>
            <CardContent>
              {kycSubmissions.length === 0 ? (
                <p className="text-sm text-muted">No KYC submissions yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>Document</TableHead>
                      <TableHead>Country</TableHead>
                      <TableHead>Last 4</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead>Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {kycSubmissions.map((k) => (
                      <TableRow key={k.id}>
                        <TableCell className="text-xs">{k.submission_number}</TableCell>
                        <TableCell className="text-xs capitalize">
                          {k.document_type.replace(/_/g, " ")}
                        </TableCell>
                        <TableCell className="text-xs">{k.document_country}</TableCell>
                        <TableCell className="font-mono-tabular text-xs">
                          ••••{k.document_number_last4}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={k.status} />
                        </TableCell>
                        <TableCell className="text-xs text-muted">
                          {k.rejection_reason ?? "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted">
                          {formatUtcDate(k.created_at)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-blue-600 dark:text-blue-400" /> Two-Factor Authentication (TOTP)
              </CardTitle>
              <CardDescription>
                Required for allowlisting withdrawal addresses and submitting withdrawals.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {user?.mfaEnabled ? (
                <form onSubmit={handleDisableMfa} className="space-y-3">
                  <Alert variant="verified">
                    <AlertTitle className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4" /> 2FA is Active
                    </AlertTitle>
                  </Alert>
                  <div className="space-y-1.5">
                    <Label>Current Password</Label>
                    <Input
                      type="password"
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>6-Digit TOTP Code</Label>
                    <Input
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      maxLength={6}
                      required
                    />
                  </div>
                  <Button type="submit" variant="destructive" size="sm">
                    Disable Two-Factor Auth
                  </Button>
                </form>
              ) : mfaEnrollment ? (
                <form onSubmit={handleVerifyMfa} className="space-y-4">
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-hairline bg-subtle/60 p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mfaEnrollment.qrCodeDataUrl}
                      alt="TOTP QR Code"
                      className="h-44 w-44 rounded-lg border border-hairline bg-white p-2"
                    />
                    <p className="font-mono-tabular text-xs text-heading">
                      Secret: {mfaEnrollment.secretBase32}
                    </p>
                  </div>
                  <Alert variant="warning">
                    <AlertTitle>Save Recovery Backup Codes (Shown Once)</AlertTitle>
                    <AlertDescription className="font-mono-tabular">
                      {mfaEnrollment.backupCodes.join(" · ")}
                    </AlertDescription>
                  </Alert>
                  <div className="space-y-1.5">
                    <Label>Enter 6-Digit Verification Code</Label>
                    <Input
                      value={mfaVerifyCode}
                      onChange={(e) => setMfaVerifyCode(e.target.value)}
                      placeholder="123456"
                      maxLength={6}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    Confirm &amp; Activate 2FA
                  </Button>
                </form>
              ) : (
                <Button onClick={handleStartMfa}>Begin 2FA Setup</Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-indigo-600 dark:text-indigo-400" /> Change Password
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
                    <TableHead>MFA Verified</TableHead>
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
                          <span className="ml-2 text-blue-600 dark:text-blue-400">(Current)</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs">
                        {s.ip_address ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">{s.mfa_verified ? "Yes" : "No"}</TableCell>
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
