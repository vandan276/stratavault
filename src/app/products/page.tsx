import Link from "next/link";
import { ArrowRight, CalendarDays, CheckCircle2, Info, Zap } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const { approvedProducts } = await getPublicSiteData();

  return (
    <PublicShell>
      <PageHero
        sticker="Investment Products"
        title="Structured, Transparent"
        highlight="USDT Plans"
        subtitle="Select an open allocation plan, activate immediately from your USDT balance, and track automated Monday–Friday settlements inside your ROI Wallet."
      />
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6 lg:px-8">
        {approvedProducts.length === 0 ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <CalendarDays className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" />
                  Upcoming Allocation Window
                </CardTitle>
                <Badge variant="default">Early Access Open</Badge>
              </div>
              <CardDescription>
                Register your Royalty 7 client account today so your wallet infrastructure and
                referral link are prepared as soon as the next plan opens.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-body">
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  "Immediate self-service activation once a plan is open",
                  "Predictable Monday–Friday distribution schedule (no weekend accrual)",
                  "Segregated ROI Wallet & Referral Wallet for institutional clarity",
                  "Automated BEP-20 (BNB Smart Chain) USDT deposits and withdrawals",
                ].map((point) => (
                  <div key={point} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                    <span>{point}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button asChild>
                  <Link href="/register">
                    Open Client Account <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/how-it-works">Review Process</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {approvedProducts.map((product) => (
              <Card key={product.id} className="fintech-card-hover overflow-hidden">
                <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="verified">Open · Instant Start</Badge>
                    <Badge variant="default">Mon–Fri Schedule</Badge>
                  </div>
                  <CardTitle className="pt-2 text-xl">{product.name}</CardTitle>
                  <CardDescription>{product.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/70 p-4">
                    <div>
                      <p className="text-xs text-muted">Minimum – Maximum</p>
                      <p className="font-mono-tabular mt-0.5 font-semibold text-heading">
                        {formatUsdt(product.minimum_investment)} –{" "}
                        {formatUsdt(product.maximum_investment)} {product.currency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Duration &amp; Payouts</p>
                      <p className="mt-0.5 font-semibold capitalize text-heading">
                        {product.duration_days} Days · {product.distribution_frequency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Principal Policy</p>
                      <p className="mt-0.5 font-medium capitalize text-heading">
                        {product.principal_repayment_policy.replace(/_/g, " ")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Activation</p>
                      <p className="mt-0.5 flex items-center gap-1 font-semibold text-[#166534] dark:text-[#b8f22c]">
                        <Zap className="h-3.5 w-3.5" /> Immediate
                      </p>
                    </div>
                  </div>
                  <Button size="lg" className="w-full" asChild>
                    <Link href="/dashboard/investments">
                      Allocate in Client Portal <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="rounded-2xl border border-hairline bg-subtle/70 p-4 text-xs leading-relaxed text-muted">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
            <p>
              <span className="font-semibold text-heading">Transparency Disclosure:</span>{" "}
              Digital asset plans involve market risk and returns are not guaranteed. Please review
              our{" "}
              <Link href="/risk-disclosure" className="underline hover:text-heading">
                Risk Disclosure
              </Link>{" "}
              before allocating funds.
            </p>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
