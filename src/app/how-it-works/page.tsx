import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const STEPS = [
  {
    num: "01",
    title: "Account Registration & Jurisdiction Screening",
    desc: "Prospective clients register with full identity details, country verification, and strong password policies. Sanctioned or restricted jurisdictions are blocked automatically.",
  },
  {
    num: "02",
    title: "Email Verification, TOTP 2FA & KYC Review",
    desc: "Clients verify email ownership, enroll RFC 6238 two-factor authentication, and upload government ID and proof-of-address documents encrypted via AES-256-GCM for Compliance Officer review.",
  },
  {
    num: "03",
    title: "Verified USDT Deposit (BEP20 or TRC20)",
    desc: "When funding a wallet, the user selects USDT and either BEP20 or TRC20. Our blockchain monitor independently inspects on-chain receipts, validates token contract addresses, enforces confirmation counts, and posts to the double-entry ledger.",
  },
  {
    num: "04",
    title: "Approved Product Allocation & Ledger Segregation",
    desc: "For legally active products, clients review the Product Disclosure Document, submit an allocation application, and track schedules, maturity dates, and distributions funded exclusively from verified external revenue pools.",
  },
  {
    num: "05",
    title: "Allowlisted Withdrawals & Compliance Settlement",
    desc: "Clients register withdrawal addresses with 2FA and cooling-off periods. Each withdrawal request locks funds in a restricted ledger hold, clears sanctions screening, and undergoes dual Finance/Compliance approval before settlement.",
  },
];

export default function HowItWorksPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            End-to-End Architecture
          </p>
          <h1 className="font-display text-4xl font-bold text-heading">How Royalty 7 Works</h1>
          <p className="text-base leading-relaxed text-body">
            Every operation follows a deterministic, auditable workflow from
            client onboarding through blockchain settlement and ledger reconciliation.
          </p>
        </div>

        <div className="space-y-4">
          {STEPS.map((s) => (
            <Card key={s.num}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular rounded-lg border border-blue-600/25 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
                    STEP {s.num}
                  </span>
                  <CardTitle className="text-lg">{s.title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-body">{s.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="border-emerald-600/20 dark:border-emerald-500/20">
          <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h3 className="text-sm font-semibold text-heading">Ready to Begin Onboarding?</h3>
                <p className="text-xs text-muted">
                  Register an account to access your wallet, security settings, and compliance status.
                </p>
              </div>
            </div>
            <Button asChild>
              <Link href="/register">
                Create Account <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
