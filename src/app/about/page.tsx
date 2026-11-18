import Link from "next/link";
import { Building2, CheckCircle2, Lock, Scale } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AboutPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-4 md:max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
              About Royalty 7
            </p>
            <h1 className="font-display text-4xl font-bold text-heading">
              Institutional Infrastructure for Transparent Digital Asset Custody
            </h1>
            <p className="text-base leading-relaxed text-body">
              Royalty 7 was architected from first principles to resolve the core
              operational failures of legacy digital asset platforms: opaque off-chain
              balances, principal co-mingling, unverified yield claims, and weak
              withdrawal controls.
            </p>
          </div>
          <div className="flex shrink-0 justify-center rounded-2xl border border-indigo-500/20 bg-surface p-6 shadow-md">
            <RoyaltyLogo className="h-32 w-auto" />
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Building2,
              title: "Double-Entry Core",
              body: "Every balance movement is recorded as a balanced debit and credit transaction enforced by deferred PostgreSQL constraints.",
            },
            {
              icon: Scale,
              title: "Regulatory Alignment",
              body: "Products, jurisdictions, and referral structures remain strictly inactive until documented legal and funding approvals exist.",
            },
            {
              icon: Lock,
              title: "Segregated Custody",
              body: "Independent BEP20 and TRC20 transaction validation prevents unverified or cross-network deposits from crediting accounts.",
            },
          ].map((c) => (
            <Card key={c.title}>
              <CardHeader>
                <c.icon className="mb-2 h-5 w-5 text-blue-600 dark:text-blue-400" />
                <CardTitle className="text-base">{c.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted">{c.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Operating Principles</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-body">
            {[
              "Zero guarantees of investment performance or risk-free returns.",
              "Strict prohibition on using new client deposits to fund distributions or rewards.",
              "Role-based separation of duties across Compliance, Finance, Support, and Audit teams.",
              "Complete, non-repudiable audit trails for every administrative and financial operation.",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{item}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button asChild>
            <Link href="/products">View Product Registry</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/aml-kyc-policy">Read AML &amp; KYC Policy</Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
