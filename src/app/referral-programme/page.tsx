import Link from "next/link";
import { ArrowRight, Award, Gift, Users, Wallet } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";

export const dynamic = "force-dynamic";

export default async function ReferralProgrammePage() {
  const { activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      <PageHero
        sticker="Partner Network"
        title="Build a 7-Level Network &"
        highlight="Earn Structured Rewards"
        subtitle="Share your personal partner link. As your organization expands across up to 7 levels, verified commissions credit automatically into your Referral Wallet."
      />
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6 lg:px-8">
        {activeReferralLevels.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Award className="h-5 w-5 text-[#166534] dark:text-[#b8f22c]" /> Active Multi-Level
                Reward Schedule
              </CardTitle>
              <CardDescription>
                Live commission tiers credited directly to your segregated Referral Wallet
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {activeReferralLevels.map((lvl) => (
                  <div
                    key={lvl.level}
                    className="rounded-2xl border border-hairline bg-subtle/75 p-4 text-center"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Level {lvl.level}
                    </p>
                    <p className="font-mono-tabular mt-1.5 text-xl font-extrabold text-[#166534] dark:text-[#b8f22c]">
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
              title: "1. Share Your Partner Link",
              body: "Every client receives a unique referral code and link inside their portal immediately upon account activation.",
            },
            {
              icon: Users,
              title: "2. Expand Across 7 Tiers",
              body: "Monitor direct referrals and downstream multi-level structures on your interactive hierarchy view while safeguarding member privacy.",
            },
            {
              icon: Wallet,
              title: "3. Segregated Referral Wallet",
              body: "Approved referral commissions credit to your dedicated Referral Wallet, separate from your trading capital and eligible for BEP-20 withdrawal.",
            },
          ].map((card) => (
            <Card key={card.title} className="fintech-card-hover">
              <CardHeader>
                <div className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <card.icon className="h-5 w-5" />
                </div>
                <CardTitle className="text-base">{card.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed text-body">
                {card.body}
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <Link href="/register">
              Obtain Your Partner Link <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/dashboard/referrals">Open Referral Dashboard</Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
