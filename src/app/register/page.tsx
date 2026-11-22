"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const COUNTRIES = [
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "CA", name: "Canada" },
  { code: "DE", name: "Germany" },
  { code: "SG", name: "Singapore" },
  { code: "CH", name: "Switzerland" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "AU", name: "Australia" },
  { code: "IN", name: "India" },
  { code: "JP", name: "Japan" },
  { code: "FR", name: "France" },
  { code: "NL", name: "Netherlands" },
  { code: "KP", name: "North Korea (Restricted)" },
  { code: "IR", name: "Iran (Restricted)" },
];

function RegisterFormContent() {
  const searchParams = useSearchParams();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [country, setCountry] = useState("US");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralCode, setReferralCode] = useState(
    () => searchParams.get("ref")?.toUpperCase() ?? ""
  );
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    userId: string;
    email: string;
    referralCode: string;
    referralUrl: string;
    welcomeEmailStatus?: "sent" | "skipped" | "failed";
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!referralCode.trim()) {
      setError("A valid referral code is required to create an account.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Password must include an uppercase letter, a lowercase letter, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please check both password fields.");
      return;
    }
    if (!acceptedPolicies) {
      setError("You must acknowledge the Risk Disclosure, Terms, and Privacy Policy.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          phoneNumber,
          country,
          password,
          confirmPassword,
          referralCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed.");
        return;
      }
      setCreated(data);
    } catch {
      setError("Network error while creating account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="corp-hero-canvas min-h-[calc(100vh-10rem)] py-14">
      <div className="corp-grid-bg mx-auto max-w-xl px-4 sm:px-6">
        <Card className="overflow-hidden rounded-3xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader className="text-center">
            <div className="flex justify-center pb-1">
              <RoyaltyLogo priority className="h-20 w-auto" />
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[#166534] dark:text-[#b8f22c]">
              <ShieldCheck className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-widest">
                Client Onboarding
              </span>
            </div>
            <CardTitle className="text-2xl">Open Your Client Account</CardTitle>
            <CardDescription>
              Invite-only registration — enter your sponsor&apos;s referral code to provision your
              Member ID, personal partner link, and dedicated ROI &amp; Referral USDT wallets.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {created ? (
              <div className="space-y-4">
                <Alert variant="verified">
                  <AlertTitle className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Account Provisioned — Ready to Sign In
                  </AlertTitle>
                  <AlertDescription className="mt-1 space-y-2">
                    <p>
                      Registered <span className="font-semibold">{created.email}</span>. Your
                      account is active immediately — no verification required.
                      {created.welcomeEmailStatus === "sent" && (
                        <> We&apos;ve emailed your Login ID, Password, and Referral Code to your inbox.</>
                      )}
                    </p>
                    <div className="space-y-1 rounded-xl border border-hairline bg-surface p-3 font-mono-tabular text-xs text-heading">
                      <p>User ID: {created.userId}</p>
                      <p>Referral Code: {created.referralCode}</p>
                      <p className="break-all">Referral URL: {created.referralUrl}</p>
                    </div>
                  </AlertDescription>
                </Alert>
                <Button size="lg" className="w-full" asChild>
                  <Link href="/login">Proceed to Sign In</Link>
                </Button>
              </div>
            ) : (
              <>
                {error && (
                  <Alert variant="destructive" className="mb-4">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName">Full Legal Name</Label>
                    <Input
                      id="fullName"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email Address</Label>
                      <Input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="phoneNumber">Phone Number</Label>
                      <Input
                        id="phoneNumber"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="+1 555 010 9999"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="country">Country of Residence</Label>
                      <Select
                        id="country"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="referralCode">
                        Referral Code <span className="text-red-500">*</span>
                      </Label>
                      <Input
                        id="referralCode"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        placeholder="Required (e.g. SVXXXXXXXX)"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password</Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min 10 chars, mixed case + digit"
                          className="pr-10"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted hover:text-heading"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="confirmPassword">Confirm Password</Label>
                      <div className="relative">
                        <Input
                          id="confirmPassword"
                          type={showConfirmPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          className="pr-10"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted hover:text-heading"
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Password must be at least 10 characters and include an uppercase letter, a
                    lowercase letter, and a number.
                  </p>

                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-body">
                    <input
                      type="checkbox"
                      checked={acceptedPolicies}
                      onChange={(e) => setAcceptedPolicies(e.target.checked)}
                      className="mt-0.5 rounded border-hairline accent-[#166534] dark:accent-[#b8f22c]"
                    />
                    <span>
                      I acknowledge the{" "}
                      <Link
                        href="/risk-disclosure"
                        className="font-medium text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        Risk Disclosure
                      </Link>
                      ,{" "}
                      <Link
                        href="/terms"
                        className="font-medium text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        Terms &amp; Conditions
                      </Link>
                      ,{" "}
                      <Link
                        href="/privacy"
                        className="font-medium text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        Privacy Policy
                      </Link>
                      , and{" "}
                      <Link
                        href="/aml-kyc-policy"
                        className="font-medium text-[#166534] hover:underline dark:text-[#b8f22c]"
                      >
                        AML/KYC Policy
                      </Link>
                      .
                    </span>
                  </label>

                  <Button type="submit" size="lg" className="w-full" disabled={loading}>
                    {loading ? "Creating Account..." : "Create Client Account"}
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-muted">
                  Already registered?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                  >
                    Sign In
                  </Link>
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <PublicShell>
      <Suspense fallback={<div className="p-16 text-center text-sm text-muted">Loading registration...</div>}>
        <RegisterFormContent />
      </Suspense>
    </PublicShell>
  );
}
