import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldCheck, Users, Wallet } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AboutPage() {
  return (
    <PublicShell>
      <PageHero
        sticker="About Royalty 7"
        title="Structured USDT Investing,"
        highlight="Built on Transparency"
        subtitle="Our mandate is straightforward: deliver disciplined digital asset plans backed by immutable ledger accounting, automated on-chain settlement, and clear client reporting."
      >
        <div className="fintech-card shrink-0 rounded-3xl p-6">
          <RoyaltyLogo className="h-28 w-auto sm:h-32" />
        </div>
      </PageHero>

      <div className="mx-auto max-w-6xl space-y-12 px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Wallet,
              title: "Segregated Dual Wallets",
              body: "Keep investment returns inside your ROI Wallet and multi-level commissions inside your Referral Wallet — permanently separated for effortless accounting.",
            },
            {
              icon: ShieldCheck,
              title: "Automated On-Chain Verification",
              body: "USDT deposits on BNB Smart Chain (BEP-20) are verified directly on-chain with real-time confirmation tracking and immutable BscScan audit records.",
            },
            {
              icon: Users,
              title: "7-Level Partner Governance",
              body: "Expand your partner network via a personal referral link and monitor multi-tier qualifications and commissions transparently from your dashboard.",
            },
          ].map((c) => (
            <Card key={c.title} className="fintech-card-hover">
              <CardHeader>
                <div className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <c.icon className="h-5 w-5" />
                </div>
                <CardTitle className="text-base">{c.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-body">{c.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Institutional Standards for Every Client</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-body">
            {[
              "Immediate self-service plan activation once your BEP-20 USDT deposit settles.",
              "Predictable Monday–Friday 12:00 AM IST distribution schedules with zero weekend ambiguity.",
              "Real-time double-entry ledger statements documenting every deposit, credit, and payout.",
              "Transparent risk disclosure: digital asset and commodity trading involve market risk and returns are never guaranteed.",
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                <span>{item}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <Link href="/register">
              Open Client Account <ArrowRight className="h-4 w-4" />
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
