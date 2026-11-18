import Link from "next/link";
import { Scale, ShieldAlert, Users } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";

export const dynamic = "force-dynamic";

export default async function ReferralProgrammePage() {
  const { referralProgramActive } = await getPublicSiteData();

  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Partner Governance
            </p>
            <Badge variant={referralProgramActive ? "verified" : "warning"}>
              {referralProgramActive ? "Approved & Active" : "Pending Compliance Activation"}
            </Badge>
          </div>
          <h1 className="font-display text-4xl font-bold text-heading">
            Referral Programme Framework
          </h1>
          <p className="text-base leading-relaxed text-body">
            StrataVault maintains a strict, compliance-governed referral
            attribution system designed to prohibit recruitment-only payouts
            and prevent principal dilution.
          </p>
        </div>

        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Mandatory Referral Compliance Rules
          </AlertTitle>
          <AlertDescription className="mt-1 space-y-1 text-sm">
            <p>
              1. Proposed referral reward tiers remain strictly inactive until
              independently approved by legal counsel and compliance governance.
            </p>
            <p>
              2. No rewards are ever paid solely for user recruitment or registration.
            </p>
            <p>
              3. Rewards cannot be funded from another client&apos;s deposited
              investment principal or deposits unless expressly permitted by an
              independently funded, legally approved model.
            </p>
          </AlertDescription>
        </Alert>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <Users className="mb-2 h-5 w-5 text-blue-600 dark:text-blue-400" />
              <CardTitle>7-Level Privacy-Protected Attribution</CardTitle>
              <CardDescription>
                Every registered user receives a unique referral code and URL.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-body">
              Downstream referral trees enforce strict personal data minimization:
              participants only view anonymized identifiers, level tiers, and
              verified activity eligibility without exposing private KYC or
              contact details of downstream users.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Scale className="mb-2 h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <CardTitle>Independent Revenue Funding Source</CardTitle>
              <CardDescription>
                Every reward ledger entry references a verified platform revenue pool.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-body">
              When eligible referral tiers are activated by Compliance and Super
              Admin governance, payouts debit strictly from the audited{" "}
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono-tabular text-xs text-heading">
                platform_referral_funding_pool
              </code>{" "}
              and carry explicit activity and funding references.
            </CardContent>
          </Card>
        </div>

        <Button asChild>
          <Link href="/register">Open Account to Generate Your Referral Link</Link>
        </Button>
      </div>
    </PublicShell>
  );
}
