"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(requiresMfa ? { totpCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }

      if (data.requiresMfa) {
        setRequiresMfa(true);
        return;
      }

      const roles: string[] = Array.isArray(data.roles) ? data.roles : [];
      const hasAdminRole = roles.some((r) =>
        ["super_admin", "finance_admin", "compliance_officer", "support_admin", "auditor"].includes(r)
      );
      router.push(hasAdminRole ? "/admin" : "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="corp-hero-canvas min-h-[calc(100vh-10rem)] py-16">
        <div className="corp-grid-bg mx-auto flex max-w-md flex-col justify-center px-4 sm:px-6">
          <Card className="overflow-hidden rounded-3xl">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
            <CardHeader className="space-y-2 text-center">
              <div className="flex justify-center pb-1">
                <RoyaltyLogo priority className="h-20 w-auto" />
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[#166534] dark:text-[#b8f22c]">
                <ShieldCheck className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-widest">
                  Client Portal Access
                </span>
              </div>
              <CardTitle className="text-2xl">Sign In to Royalty 7</CardTitle>
              <CardDescription>
                Access your segregated USDT wallets, weekday ROI credits, and partner ledger.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {requiresMfa && (
                <Alert variant="info" className="mb-4">
                  <AlertTitle className="flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4" /> Two-Factor Authentication Required
                  </AlertTitle>
                  <AlertDescription>
                    Enter the 6-digit TOTP code from your authenticator app or a backup recovery
                    code.
                  </AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={requiresMfa}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <Link
                      href="/forgot-password"
                      className="text-xs font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={requiresMfa}
                    required
                  />
                </div>

                {requiresMfa && (
                  <div className="space-y-1.5">
                    <Label htmlFor="totpCode">2FA / Backup Code</Label>
                    <Input
                      id="totpCode"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="123456"
                      autoFocus
                      required
                    />
                  </div>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  <Lock className="h-4 w-4" />
                  {loading
                    ? "Authenticating..."
                    : requiresMfa
                    ? "Verify & Sign In"
                    : "Sign In"}
                </Button>
              </form>

              <p className="mt-6 text-center text-xs text-muted">
                New to Royalty 7?{" "}
                <Link
                  href="/register"
                  className="font-semibold text-[#166534] hover:underline dark:text-[#b8f22c]"
                >
                  Open a Client Account
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
