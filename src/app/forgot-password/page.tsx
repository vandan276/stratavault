"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, KeyRound } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function ForgotPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to request password reset.");
      } else {
        setDoneMessage(data.message);
        if (data.devResetToken) setDevResetToken(data.devResetToken);
      }
    } catch {
      setError("Network error while requesting password reset.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteReset(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to reset password.");
      } else {
        setDoneMessage(data.message);
      }
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="corp-hero-canvas min-h-[calc(100vh-10rem)] py-16">
      <div className="corp-grid-bg mx-auto max-w-md px-4 sm:px-6">
        <Card className="overflow-hidden rounded-3xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader className="text-center">
            <div className="flex justify-center pb-1">
              <RoyaltyLogo className="h-20 w-auto" />
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[#166534] dark:text-[#b8f22c]">
              <KeyRound className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-widest">
                Account Recovery
              </span>
            </div>
            <CardTitle className="text-2xl">
              {token ? "Set a New Password" : "Forgot Password"}
            </CardTitle>
            <CardDescription>
              {token
                ? "Choose a strong new password. All existing sessions will be signed out."
                : "Enter your registered email address to receive a single-use 1-hour reset link."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {error && (
              <Alert variant="destructive" className="mb-4">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {doneMessage && (
              <Alert variant="verified" className="mb-4">
                <AlertTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Success
                </AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>{doneMessage}</p>
                  {devResetToken && (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/forgot-password?token=${devResetToken}`}>
                        Open Reset Form (Local Dev Token)
                      </Link>
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {token ? (
              <form onSubmit={handleCompleteReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="password">New Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {loading ? "Resetting..." : "Update Password"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleRequestReset} className="space-y-4">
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
                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {loading ? "Dispatching..." : "Request Reset Link"}
                </Button>
              </form>
            )}

            <p className="mt-5 text-center text-xs text-muted">
              <Link
                href="/login"
                className="font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
              >
                Return to Sign In
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <PublicShell>
      <Suspense fallback={<div className="p-16 text-center text-sm text-muted">Loading...</div>}>
        <ForgotPasswordInner />
      </Suspense>
    </PublicShell>
  );
}
