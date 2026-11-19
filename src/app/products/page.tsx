import Link from "next/link";
import { ArrowRight, CalendarDays, CheckCircle2, Info, Sparkles, Zap } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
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
      <section className="royal-hero-canvas border-b border-amber-400/20 text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 space-y-3">
          <p className="inline-flex items-center gap-1.5 font-royal text-xs font-bold uppercase tracking-widest text-amber-300">
            <Sparkles className="h-3.5 w-3.5" /> Investment Plans
          </p>
          <h1 className="font-display text-4xl font-extrabold text-white">
            Simple, <span className="royalty-gold-text">Transparent USDT Plans</span>
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-slate-200/90">
            Choose an open plan, activate immediately with your USDT balance, and
            track Monday–Friday returns straight inside your ROI Wallet.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">

        {approvedProducts.length === 0 ? (
          <Card className="border-indigo-500/20">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <CalendarDays className="h-5 w-5 text-indigo-600 dark:text-amber-400" />
                  New Plans Opening Soon
                </CardTitle>
                <Badge variant="violet">Early Access Open</Badge>
              </div>
              <CardDescription>
                Create your free Royalty 7 account today so your wallet and referral link
                are ready as soon as the next plan opens.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-body">
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  "Instant self-service activation once a plan is live",
                  "Predictable Monday–Friday payout schedule (no weekends)",
                  "Separate ROI Wallet & Referral Wallet for clear tracking",
                  "Fast BEP20 & TRC20 USDT deposits and withdrawals",
                ].map((point) => (
                  <div key={point} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{point}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 flex flex-wrap gap-3">
                <Button asChild>
                  <Link href="/register">
                    Create Free Account <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/how-it-works">See How It Works</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {approvedProducts.map((product) => (
              <Card
                key={product.id}
                className="fintech-card-hover overflow-hidden border-t-2 border-t-indigo-600"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="verified">Open Now · Instant Start</Badge>
                    <Badge variant="warning">Mon–Fri Schedule</Badge>
                  </div>
                  <CardTitle className="pt-2 text-xl">{product.name}</CardTitle>
                  <CardDescription>{product.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/60 p-4">
                    <div>
                      <p className="text-xs text-muted">Minimum – Maximum</p>
                      <p className="font-mono-tabular mt-0.5 font-semibold text-heading">
                        {formatUsdt(product.minimum_investment)} –{" "}
                        {formatUsdt(product.maximum_investment)} {product.currency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Duration &amp; Payouts</p>
                      <p className="mt-0.5 font-semibold text-heading capitalize">
                        {product.duration_days} Days · {product.distribution_frequency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Principal Return</p>
                      <p className="mt-0.5 font-medium text-heading capitalize">
                        {product.principal_repayment_policy.replace(/_/g, " ")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Activation</p>
                      <p className="mt-0.5 flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                        <Zap className="h-3.5 w-3.5" /> Immediate
                      </p>
                    </div>
                  </div>
                  <Button size="lg" className="w-full" asChild>
                    <Link href="/dashboard/investments">
                      Invest Now in Portal <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="rounded-2xl border border-hairline bg-subtle/60 p-4 text-xs leading-relaxed text-muted">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-amber-400" />
            <p>
              <span className="font-semibold text-heading">Transparency Note:</span>{" "}
              Cryptocurrency plans involve market risk and returns are not guaranteed.
              Please review our{" "}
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
