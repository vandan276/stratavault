"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/layout/auth-shell";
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

interface OtpStepState {
  otpChallengeId: string;
  maskedEmail: string;
  expiresInMinutes: number;
  devOtpCode?: string;
}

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

  const [otpStep, setOtpStep] = useState<OtpStepState | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    userId: string;
    email: string;
    referralCode: string;
    referralUrl: string;
    welcomeEmailStatus?: "sent" | "skipped" | "failed";
  } | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  function validateRegistrationFields(): string | null {
    if (!referralCode.trim()) {
      return "A valid referral code is required to create an account.";
    }
    if (password.length < 10) {
      return "Password must be at least 10 characters long.";
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return "Password must include an uppercase letter, a lowercase letter, and a number.";
    }
    if (password !== confirmPassword) {
      return "Passwords do not match. Please check both password fields.";
    }
    if (!acceptedPolicies) {
      return "You must acknowledge the Risk Disclosure, Terms, and Privacy Policy.";
    }
    return null;
  }

  async function requestOtp(isResend = false) {
    const validationError = validateRegistrationFields();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (isResend) {
      setResending(true);
    } else {
      setLoading(true);
    }
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/auth/register/otp", {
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
        setError(data.error || "Unable to send verification code.");
        return;
      }

      setOtpStep({
        otpChallengeId: data.otpChallengeId,
        maskedEmail: data.maskedEmail || email,
        expiresInMinutes: data.expiresInMinutes ?? 10,
        devOtpCode: data.devOtpCode,
      });
      setOtpCode("");
      setResendCooldown(data.resendCooldownSeconds ?? 45);
      setNotice(
        isResend
          ? `A fresh 6-digit verification code has been emailed to ${data.maskedEmail || email}.`
          : `We emailed a 6-digit verification code to ${data.maskedEmail || email}. Please check your inbox (and spam folder).`
      );
    } catch {
      setError("Network error while sending verification email.");
    } finally {
      setLoading(false);
      setResending(false);
    }
  }

  async function handleRequestOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    await requestOtp(false);
  }

  async function handleVerifyAndCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!otpStep) return;

    const cleanCode = otpCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setError("Please enter the 6-digit verification code sent to your email.");
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);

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
          otpChallengeId: otpStep.otpChallengeId,
          otpCode: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed. Please check the code and try again.");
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
    <div>
      <div className="mx-auto w-full max-w-xl">
        <Card className="overflow-hidden rounded-3xl">
          <CardHeader className="text-center">
            <div className="flex justify-center pb-1">
              <RoyaltyLogo priority className="h-20 w-auto" />
            </div>
            <div className="flex items-center justify-center gap-1.5 text-royal dark:text-gold">
              {otpStep && !created ? (
                <MailCheck className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span className="text-xs font-semibold uppercase tracking-widest">
                {otpStep && !created ? "Email OTP Verification" : "Client Onboarding"}
              </span>
            </div>
            <CardTitle className="text-2xl">
              {created
                ? "Account Created"
                : otpStep
                ? "Verify Your Email Address"
                : "Open Your Client Account"}
            </CardTitle>
            <CardDescription>
              {created
                ? "Your email has been verified and your Royalty 7 account is ready."
                : otpStep
                ? `Enter the 6-digit security code sent to ${otpStep.maskedEmail} to complete registration.`
                : "Invite-only registration — enter your sponsor's referral code and verify your email via OTP to provision your account."}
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
                      Verified and registered <span className="font-semibold">{created.email}</span>.
                      Your account is active and ready to sign in.
                      {created.welcomeEmailStatus === "sent" && (
                        <> We&apos;ve also emailed your Login ID and Referral Code to your inbox.</>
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
            ) : otpStep ? (
              <div className="space-y-4">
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
                {otpStep.devOtpCode && (
                  <Alert variant="warning">
                    <AlertDescription className="font-mono-tabular text-xs">
                      Local Dev OTP Code: <strong>{otpStep.devOtpCode}</strong>
                    </AlertDescription>
                  </Alert>
                )}

                <form onSubmit={handleVerifyAndCreate} className="space-y-4">
                  <div className="space-y-2 text-center">
                    <Label htmlFor="otpCode" className="text-xs uppercase tracking-wider text-muted">
                      6-Digit Email Verification Code
                    </Label>
                    <Input
                      id="otpCode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      className="h-14 text-center font-mono-tabular text-2xl font-bold tracking-[0.45em]"
                      required
                    />
                    <p className="text-xs text-muted">
                      Code sent to <span className="font-semibold text-heading">{otpStep.maskedEmail}</span> · Expires in{" "}
                      {otpStep.expiresInMinutes} minutes
                    </p>
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    disabled={loading || otpCode.length !== 6}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Verifying &amp; Creating Account...
                      </>
                    ) : (
                      "Verify Code & Create Account"
                    )}
                  </Button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={loading || resending}
                    onClick={() => {
                      setOtpStep(null);
                      setOtpCode("");
                      setError(null);
                      setNotice(null);
                    }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Edit Email / Details
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading || resending || resendCooldown > 0}
                    onClick={() => void requestOtp(true)}
                  >
                    {resending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend Code"}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {error && (
                  <Alert variant="destructive" className="mb-4">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <form onSubmit={handleRequestOtpSubmit} className="space-y-4">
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
                      className="mt-0.5 rounded border-hairline accent-royal dark:accent-gold"
                    />
                    <span>
                      I acknowledge the{" "}
                      <Link
                        href="/risk-disclosure"
                        className="font-medium text-royal hover:underline dark:text-gold"
                      >
                        Risk Disclosure
                      </Link>
                      ,{" "}
                      <Link
                        href="/terms"
                        className="font-medium text-royal hover:underline dark:text-gold"
                      >
                        Terms &amp; Conditions
                      </Link>
                      ,{" "}
                      <Link
                        href="/privacy"
                        className="font-medium text-royal hover:underline dark:text-gold"
                      >
                        Privacy Policy
                      </Link>
                      , and{" "}
                      <Link
                        href="/aml-kyc-policy"
                        className="font-medium text-royal hover:underline dark:text-gold"
                      >
                        AML/KYC Policy
                      </Link>
                      .
                    </span>
                  </label>

                  <Button type="submit" size="lg" className="w-full" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Sending Verification Code...
                      </>
                    ) : (
                      "Send Email Verification Code"
                    )}
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-muted">
                  Already registered?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-royal hover:underline dark:text-gold"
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
    <AuthShell>
      <Suspense fallback={<div className="p-16 text-center text-sm text-muted">Loading registration...</div>}>
        <RegisterFormContent />
      </Suspense>
    </AuthShell>
  );
}
