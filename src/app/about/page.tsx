import Link from "next/link";
import { ArrowRight, CheckCircle2, Crown, ShieldCheck, Users, Wallet } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AboutPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8 space-y-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-4 md:max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-50/90 px-3.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
              <Crown className="h-3.5 w-3.5 text-amber-500" /> About Royalty 7
            </div>
            <h1 className="font-display text-4xl font-bold text-heading">
              Simple, Transparent USDT Investing Built for Everyday Members
            </h1>
            <p className="text-base leading-relaxed text-body">
              Royalty 7 was created with one clear goal: make digital asset plans easy
              to understand, simple to join, and completely transparent to track—without
              confusing interfaces or hidden balances.
            </p>
          </div>
          <div className="flex shrink-0 justify-center rounded-2xl border border-indigo-500/20 bg-surface p-6 shadow-lg">
            <RoyaltyLogo className="h-32 w-auto" />
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Wallet,
              title: "Dual Wallets for Clarity",
              body: "Keep your investment returns inside your ROI Wallet and team earnings inside your Referral Wallet—always separate and easy to track.",
            },
            {
              icon: ShieldCheck,
              title: "Automatic On-Chain Tracking",
              body: "USDT deposits on BEP20 and TRC20 are verified directly on the blockchain with live confirmation updates and instant history records.",
            },
            {
              icon: Users,
              title: "Community-First Growth",
              body: "Share your personal Royalty 7 link to build a 7-level team and monitor every reward transparently right from your dashboard.",
            },
          ].map((c) => (
            <Card key={c.title} className="fintech-card-hover">
              <CardHeader>
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:bg-amber-400/15 dark:text-amber-400">
                  <c.icon className="h-5 w-5" />
                </div>
                <CardTitle className="text-base">{c.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted">{c.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="border-indigo-500/20">
          <CardHeader>
            <CardTitle>Our Promise to Every Member</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-body">
            {[
              "Instant plan activation—no unnecessary delays once your USDT is in your wallet.",
              "Clear Monday-to-Friday payout schedules (no weekend interest surprises).",
              "Live, easy-to-read wallet statements showing every deposit, credit, and payout.",
              "Honest communication: digital assets involve market risk and we never make unrealistic guaranteed claims.",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{item}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <Link href="/register">
              Create Free Account <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/products">Explore Investment Plans</Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
