"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"loading" | "verified" | "error">(() =>
    token ? "loading" : "verified"
  );
  const [message, setMessage] = useState(() =>
    token
      ? "Verifying email token..."
      : "No verification is required — your Royalty 7 account is active immediately after registration."
  );

  useEffect(() => {
    if (!token) return;

    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setStatus("error");
          setMessage(data.error || "Invalid or expired verification token.");
        } else {
          setStatus("verified");
          setMessage("Your email address has been verified successfully.");
        }
      })
      .catch(() => {
        setStatus("error");
        setMessage("Network error during verification.");
      });
  }, [token]);

  return (
    <div className="corp-hero-canvas min-h-[calc(100vh-10rem)] py-20">
      <div className="corp-grid-bg mx-auto max-w-md px-4">
        <Card className="overflow-hidden rounded-3xl text-center">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
          <CardHeader>
            <div className="flex justify-center pb-2">
              <RoyaltyLogo className="h-20 w-auto" />
            </div>
            <CardTitle className="flex flex-col items-center gap-3">
              {status === "verified" && (
                <CheckCircle2 className="h-10 w-10 text-[#166534] dark:text-[#b8f22c]" />
              )}
              {status === "error" && (
                <XCircle className="h-10 w-10 text-red-600 dark:text-red-400" />
              )}
              Email Verification
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-body">{message}</p>
            <Button size="lg" asChild className="w-full">
              <Link href="/login">Go to Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <PublicShell>
      <Suspense fallback={<div className="p-16 text-center text-sm text-muted">Verifying...</div>}>
        <VerifyEmailInner />
      </Suspense>
    </PublicShell>
  );
}
