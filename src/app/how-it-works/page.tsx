import Link from "next/link";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const STEPS = [
  {
    num: "01",
    title: "Create Your Free Account",
    desc: "Sign up with your name, email, and password in less than a minute. You instantly get your unique Member ID, personal referral link, and your Main, ROI, and Referral USDT wallets.",
  },
  {
    num: "02",
    title: "Deposit USDT (BEP20 or TRC20)",
    desc: "Open Deposit USDT in your dashboard, choose BEP20 or TRC20, and scan the QR code or copy the deposit address. Confirmations are tracked automatically until your USDT balance is ready.",
  },
  {
    num: "03",
    title: "Choose a Plan & Activate Instantly",
    desc: "Browse active USDT plans, review the simple terms, enter your amount, and click Invest Now. Your plan starts immediately—no waiting for manual approval.",
  },
  {
    num: "04",
    title: "Earn Mon–Fri ROI & Grow Your Team",
    desc: "Weekday payouts (Monday–Friday) credit straight into your ROI Wallet, while team rewards across up to 7 levels go straight into your Referral Wallet.",
  },
  {
    num: "05",
    title: "Withdraw USDT Anytime",
    desc: "Save your preferred BEP20 or TRC20 withdrawal wallet and request payouts from your Main, ROI, or Referral wallet with full live status tracking.",
  },
];

export default function HowItWorksPage() {
  return (
    <PublicShell>
      <section className="royal-hero-canvas border-b border-amber-400/20 text-white">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 space-y-3">
          <p className="inline-flex items-center gap-1.5 font-royal text-xs font-bold uppercase tracking-widest text-amber-300">
            <Sparkles className="h-3.5 w-3.5" /> Simple Step-by-Step Guide
          </p>
          <h1 className="font-display text-4xl font-extrabold text-white">
            How <span className="royalty-gold-text">Royalty 7</span> Works
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-200/90">
            From opening your account to tracking weekday payouts and withdrawals,
            everything on Royalty 7 is built to be fast, clear, and effortless.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">

        <div className="space-y-4">
          {STEPS.map((s) => (
            <Card key={s.num} className="fintech-card-hover">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular rounded-lg border border-indigo-600/25 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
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

        <Card className="border-indigo-500/25 bg-gradient-to-r from-indigo-50/70 via-surface to-amber-50/40 dark:from-indigo-950/35 dark:to-amber-950/15">
          <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h3 className="text-base font-semibold text-heading">
                  Ready to Get Started?
                </h3>
                <p className="text-xs text-muted">
                  Open your free account now and unlock your dual ROI &amp; Referral wallets.
                </p>
              </div>
            </div>
            <Button size="lg" asChild>
              <Link href="/register">
                Create Free Account <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
