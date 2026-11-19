import Link from "next/link";
import { ArrowRight, Award, Crown, Gift, Users, Wallet } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";

export const dynamic = "force-dynamic";

export default async function ReferralProgrammePage() {
  const { referralProgramActive, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-50/90 px-3.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
              <Crown className="h-3.5 w-3.5 text-amber-500" /> Refer &amp; Earn
            </span>
            <Badge variant={referralProgramActive ? "verified" : "violet"}>
              {referralProgramActive ? "Active Rewards Live" : "7-Level Program"}
            </Badge>
          </div>
          <h1 className="font-display text-4xl font-bold text-heading">
            Build Your 7-Level Team &amp; Earn Extra USDT
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-body">
            Share your personal Royalty 7 invite link with friends and partners.
            As your community grows across up to 7 levels, your referral rewards
            go straight into your dedicated{" "}
            <strong className="font-semibold text-heading">Referral Wallet</strong>.
          </p>
        </div>

        {activeReferralLevels.length > 0 && (
          <Card className="border-indigo-500/25 bg-gradient-to-br from-indigo-50/60 via-surface to-amber-50/30 dark:from-indigo-950/35 dark:to-amber-950/15">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Award className="h-5 w-5 text-amber-500" /> Current Active Reward Levels
              </CardTitle>
              <CardDescription>
                Live reward percentages credited directly to your Referral Wallet
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {activeReferralLevels.map((lvl) => (
                  <div
                    key={lvl.level}
                    className="rounded-xl border border-indigo-500/20 bg-surface p-3.5 text-center shadow-xs"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Level {lvl.level}
                    </p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold text-indigo-700 dark:text-amber-300">
                      {Number(lvl.approved_percentage)}%
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Gift,
              title: "1. Share Your Personal Link",
              body: "Every member receives a unique referral code and link inside their dashboard right after signing up.",
            },
            {
              icon: Users,
              title: "2. Grow Up to 7 Levels Deep",
              body: "Track your direct referrals and multi-level network cleanly on your interactive team tree—while keeping member privacy protected.",
            },
            {
              icon: Wallet,
              title: "3. Paid Into Your Referral Wallet",
              body: "All referral commissions land in your dedicated Referral Wallet, separate from your main balance and ready to withdraw in USDT.",
            },
          ].map((card) => (
            <Card key={card.title} className="fintech-card-hover">
              <CardHeader>
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:bg-amber-400/15 dark:text-amber-400">
                  <card.icon className="h-5 w-5" />
                </div>
                <CardTitle className="text-base">{card.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed text-muted">
                {card.body}
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <Link href="/register">
              Get Your Personal Referral Link <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/dashboard/referrals">Open My Referral Dashboard</Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
