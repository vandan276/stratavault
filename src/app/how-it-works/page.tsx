import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [
  {
    num: "01",
    title: "Open Your Client Account",
    desc: "Register with your sponsor's referral code, contact details, and password in under a minute. You receive an instant Member ID, personal referral link, and segregated Main, ROI, and Referral USDT wallets.",
  },
  {
    num: "02",
    title: "Deposit USDT via BEP-20",
    desc: "Open Deposit USDT inside your client portal to generate a dedicated BNB Smart Chain (BEP-20) address and QR code. On-chain confirmations are tracked automatically until your Main Wallet is credited.",
  },
  {
    num: "03",
    title: "Select a Plan & Activate Immediately",
    desc: "Review active USDT plans and disclosure terms, specify your allocation (from 10 USDT), and activate immediately with self-service execution — zero manual approval delays.",
  },
  {
    num: "04",
    title: "Receive Mon–Fri Distributions & Network Rewards",
    desc: "Automated weekday payouts (Monday–Friday at 12:00 AM IST) credit directly to your ROI Wallet, while partner commissions across up to 7 levels settle in your Referral Wallet.",
  },
  {
    num: "05",
    title: "Withdraw Profits on BEP-20",
    desc: "Allowlist your preferred BEP-20 (BNB Smart Chain) destination address and request withdrawals in standardized round steps (10 USDT minimum) with full status tracking.",
  },
];

export default function HowItWorksPage() {
  return (
    <PublicShell>
      <PageHero
        sticker="Process Overview"
        title="How Royalty 7"
        highlight="Operates"
        subtitle="From client onboarding to automated weekday ROI settlements and allowlisted BEP-20 withdrawals, every workflow is structured, auditable, and self-service."
      />
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {STEPS.map((s) => (
            <Card key={s.num} className="fintech-card-hover">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular rounded-full border border-[#166534]/25 bg-[#e6f8b5] px-3 py-1 text-xs font-bold text-[#0a2310] dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/15 dark:text-[#ccf852]">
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

        <div className="paynx-lime-card rounded-3xl p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0d2b14]" />
              <div>
                <h3 className="font-display text-lg font-bold text-[#091a07]">
                  Ready to Activate Your Portal?
                </h3>
                <p className="text-sm text-[#0d3116]/80">
                  Open your client account now and access your segregated ROI and Referral wallets.
                </p>
              </div>
            </div>
            <Link
              href="/register"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#0a1d08] px-6 text-sm font-semibold text-[#d5fa69] transition-colors hover:bg-[#143310]"
            >
              Open Client Account <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
