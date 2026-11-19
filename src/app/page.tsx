import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Crown,
  Layers,
  Network,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "How quickly can I get started on Royalty 7?",
    a: "It takes less than a minute. Create your free account, verify your email, deposit USDT via BEP20 or TRC20, and activate any available plan immediately—no lengthy paperwork or manual waiting.",
  },
  {
    q: "How do the two wallets (ROI Wallet and Referral Wallet) work?",
    a: "Your dashboard keeps your earnings crystal clear with two dedicated wallets alongside your main balance: investment returns go into your ROI Wallet, while team commissions go into your Referral Wallet. You can track and withdraw from any wallet anytime.",
  },
  {
    q: "When are plan payouts scheduled?",
    a: "All investment schedules run Monday through Friday (weekdays only). No interest accrues on Saturdays or Sundays, so your calendar is clean and predictable.",
  },
  {
    q: "Which USDT networks are supported for deposits and withdrawals?",
    a: "Royalty 7 supports Tether (USDT) on both BNB Smart Chain (BEP20) and TRON (TRC20) for fast, low-cost transfers with automatic on-chain tracking.",
  },
  {
    q: "Are investment returns guaranteed?",
    a: "No—we believe in complete honesty. Cryptocurrency investments carry market and protocol risk, and returns are never guaranteed. Please review each plan's terms and our Risk Disclosure before investing.",
  },
];

export default async function HomePage() {
  const { approvedProducts, networks, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* 1. Cinematic Royal Sapphire & Metallic Gold Hero */}
      <section className="royal-hero-canvas overflow-hidden border-b border-amber-400/20 text-white">
        <div className="royal-grid-bg">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
              <div className="space-y-6 lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/12 px-4 py-1.5 text-xs font-semibold text-amber-300 shadow-sm backdrop-blur-md">
                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                  <span className="font-royal tracking-widest">ROYALTY 7 · INVEST • EARN • GROW</span>
                </div>

                <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[3.85rem] lg:leading-[1.04]">
                  Grow Your USDT with{" "}
                  <span className="royalty-gold-text">Royal Clarity</span> &amp; Control
                </h1>

                <p className="max-w-2xl text-base leading-relaxed text-slate-200/90 sm:text-lg">
                  Deposit USDT effortlessly via BEP20 or TRC20, activate structured
                  plans in one click, track Mon–Fri returns in your dedicated{" "}
                  <strong className="font-semibold text-amber-300">ROI Wallet</strong>,
                  and build a 7-level income stream in your{" "}
                  <strong className="font-semibold text-sky-300">Referral Wallet</strong>.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  <Button size="lg" variant="gold" asChild>
                    <Link href="/register">
                      Create Free Account
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-white/25 bg-white/10 text-white hover:border-amber-400/50 hover:bg-white/15 hover:text-white"
                    asChild
                  >
                    <Link href="/products">Explore Plans</Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="ghost"
                    className="text-slate-200 hover:bg-white/10 hover:text-white"
                    asChild
                  >
                    <Link href="/how-it-works">How It Works</Link>
                  </Button>
                </div>

                {/* Luminous Quick Highlights */}
                <div className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
                  {[
                    { icon: Zap, text: "Instant Plan Start" },
                    { icon: CalendarDays, text: "Mon–Fri Payouts" },
                    { icon: Wallet, text: "ROI + Referral Wallets" },
                    { icon: Users, text: "7-Level Team Rewards" },
                  ].map((pill) => (
                    <div
                      key={pill.text}
                      className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2.5 text-xs font-medium text-slate-100 backdrop-blur-md"
                    >
                      <pill.icon className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{pill.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Luxury Frosted Sapphire & Gold Showcase Card */}
              <div className="lg:col-span-5">
                <div className="royal-glass-card overflow-hidden rounded-3xl">
                  <div className="border-b border-white/10 bg-gradient-to-br from-indigo-500/20 via-transparent to-amber-500/15 px-6 pt-7 pb-5">
                    <div className="r7-float mb-4 flex justify-center border-b border-white/10 pb-5">
                      <RoyaltyLogo
                        forceLight
                        priority
                        className="h-32 w-auto sm:h-36 drop-shadow-[0_12px_32px_rgba(251,191,36,0.28)]"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-royal text-[11px] font-bold uppercase tracking-widest text-amber-300">
                        All-In-One Member Portal
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live Now
                      </span>
                    </div>
                    <h2 className="font-display pt-1.5 text-lg font-bold text-white">
                      Everything Built for Effortless Growth
                    </h2>
                  </div>

                  <div className="divide-y divide-white/10 px-6 py-2 text-sm">
                    {[
                      {
                        icon: Wallet,
                        color: "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30",
                        label: "Dual Wallets",
                        value: "ROI Wallet + Referral Wallet",
                        sub: "Keep plan returns & team bonuses neatly separate",
                      },
                      {
                        icon: Zap,
                        color: "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30",
                        label: "Self-Service Investing",
                        value: "Instant Plan Activation",
                        sub: "Start any active plan immediately—zero waiting",
                      },
                      {
                        icon: Network,
                        color: "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30",
                        label: "Fast USDT Transfers",
                        value: "BEP20 & TRC20 Supported",
                        sub: "Live QR codes & automatic confirmation tracking",
                      },
                      {
                        icon: ShieldCheck,
                        color: "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30",
                        label: "Crystal Clear Records",
                        value: "100% Live Activity History",
                        sub: "Track every deposit, credit & withdrawal live",
                      },
                    ].map((item) => (
                      <div key={item.label} className="flex items-start gap-3.5 py-3.5">
                        <div className={`mt-0.5 rounded-xl p-2.5 ${item.color}`}>
                          <item.icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                            {item.label}
                          </p>
                          <p className="font-semibold text-white">{item.value}</p>
                          <p className="text-xs text-slate-300/80">{item.sub}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Why Choose Royalty 7 */}
      <section className="py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center space-y-3">
            <Badge variant="violet" className="px-3.5 py-1">
              <Sparkles className="h-3.5 w-3.5" /> Why Choose Royalty 7
            </Badge>
            <h2 className="font-display text-3xl font-bold text-heading sm:text-4xl">
              Crafted to Feel Simple, Fast &amp;{" "}
              <span className="royalty-accent">Effortlessly Clear</span>
            </h2>
            <p className="text-sm leading-relaxed text-body sm:text-base">
              No complicated dashboards or hidden numbers—Royalty 7 gives you a rich,
              modern experience from your very first USDT deposit.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Two Dedicated Wallets",
                desc: "Plan returns credit into your ROI Wallet and team rewards into your Referral Wallet—always organized and ready to withdraw.",
                icon: Layers,
                accent: "from-emerald-500 to-teal-600",
                borderTop: "border-t-emerald-500",
              },
              {
                title: "One-Click Activation",
                desc: "Once your USDT arrives, choose any active plan and activate immediately—zero manual waiting or paperwork.",
                icon: Zap,
                accent: "from-indigo-500 to-blue-600",
                borderTop: "border-t-indigo-500",
              },
              {
                title: "Mon–Fri Schedule",
                desc: "Clean, predictable Monday-to-Friday payout schedules (no weekend accrual) visible right inside your portal.",
                icon: CalendarDays,
                accent: "from-amber-400 to-orange-500",
                borderTop: "border-t-amber-500",
              },
              {
                title: "Real-Time Tracking",
                desc: "Watch every BEP20/TRC20 confirmation, active position, daily payout, and withdrawal update live.",
                icon: ShieldCheck,
                accent: "from-violet-500 to-purple-600",
                borderTop: "border-t-violet-500",
              },
            ].map((item) => (
              <Card
                key={item.title}
                className={`fintech-card-hover border-t-2 ${item.borderTop}`}
              >
                <CardHeader className="pb-3">
                  <div
                    className={`mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${item.accent} text-white shadow-md`}
                  >
                    <item.icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-lg">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 3. VIP Investment Plans Showcase */}
      <section className="bg-surface/60 py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <p className="font-royal text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-amber-400">
                Investment Plans
              </p>
              <h2 className="font-display text-3xl font-bold text-heading sm:text-4xl">
                Active USDT Plans Ready to Start
              </h2>
              <p className="max-w-2xl text-sm text-body">
                Clear terms, Mon–Fri payout schedules, and instant self-service activation straight from your wallet.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link href="/products">
                Explore All Plans <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-10">
            {approvedProducts.length === 0 ? (
              <div className="royal-banner overflow-hidden rounded-3xl border border-amber-400/25 p-8 text-white shadow-xl sm:p-10">
                <div className="relative flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
                  <div className="max-w-2xl space-y-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" /> Opening Soon
                    </span>
                    <h3 className="font-display text-2xl font-bold text-white">
                      Create Your Free Account for Early Access
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-200">
                      Register today to claim your unique Member ID, share your 7-level
                      referral link, and be ready the moment our next USDT plan opens.
                    </p>
                  </div>
                  <Button size="lg" variant="gold" asChild>
                    <Link href="/register">
                      Get Started Free <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((prod) => (
                  <Card
                    key={prod.id}
                    className="fintech-card-hover flex flex-col justify-between overflow-hidden border-indigo-500/25"
                  >
                    <div>
                      <div className="bg-gradient-to-r from-[#0b153c] via-[#17255a] to-[#231954] px-6 py-5 text-white">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                            Open Now
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                            Mon–Fri Payouts
                          </span>
                        </div>
                        <h3 className="font-display pt-3 text-xl font-bold text-white">
                          {prod.name}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-300">
                          {prod.description}
                        </p>
                      </div>
                      <CardContent className="space-y-4 pt-5 text-sm">
                        <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/70 p-4">
                          <div>
                            <span className="text-[11px] uppercase tracking-wide text-muted">
                              Minimum
                            </span>
                            <p className="font-mono-tabular font-bold text-heading">
                              {formatUsdt(prod.minimum_investment)} USDT
                            </p>
                          </div>
                          <div>
                            <span className="text-[11px] uppercase tracking-wide text-muted">
                              Maximum
                            </span>
                            <p className="font-mono-tabular font-bold text-heading">
                              {formatUsdt(prod.maximum_investment)} USDT
                            </p>
                          </div>
                          <div>
                            <span className="text-[11px] uppercase tracking-wide text-muted">
                              Duration
                            </span>
                            <p className="font-bold text-heading">
                              {prod.duration_days} Days
                            </p>
                          </div>
                          <div>
                            <span className="text-[11px] uppercase tracking-wide text-muted">
                              Schedule
                            </span>
                            <p className="font-bold capitalize text-heading">
                              {prod.distribution_frequency}
                            </p>
                          </div>
                        </div>
                      </CardContent>
                    </div>
                    <div className="px-6 pb-6">
                      <Button size="lg" className="w-full" asChild>
                        <Link href="/dashboard/investments">
                          Start Investing <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. How It Works — 4 Effortless Steps */}
      <section className="py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center space-y-2">
            <p className="font-royal text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-amber-400">
              Simple 4-Step Process
            </p>
            <h2 className="font-display text-3xl font-bold text-heading sm:text-4xl">
              Start Growing in Minutes
            </h2>
            <p className="text-sm text-body">
              Getting started on Royalty 7 is fast, clear, and completely self-service.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Create Your Account",
                body: "Sign up in under a minute to receive your Member ID, personal referral link, and dual USDT wallets.",
              },
              {
                step: "02",
                title: "Deposit USDT Easily",
                body: "Choose BEP20 or TRC20, scan your QR code or copy the address, and watch confirmations update live.",
              },
              {
                step: "03",
                title: "Activate Any Plan",
                body: "Choose your amount and click Invest—your plan activates immediately with a Mon–Fri schedule.",
              },
              {
                step: "04",
                title: "Track & Withdraw",
                body: "Monitor your ROI Wallet and Referral Wallet anytime and request USDT payouts to your wallet.",
              },
            ].map((item) => (
              <Card key={item.step} className="fintech-card-hover relative overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-indigo-600 via-blue-500 to-amber-400" />
                <CardHeader className="pb-2">
                  <span className="inline-flex w-fit items-center rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-3 py-1 font-mono-tabular text-xs font-bold text-white shadow-xs">
                    STEP {item.step}
                  </span>
                  <CardTitle className="pt-3 text-lg">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted">{item.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Dual Wallets & 7-Level Referral Showcase */}
      <section className="bg-surface/60 py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-2">
            <Card className="fintech-card-hover overflow-hidden border-emerald-500/30 bg-gradient-to-br from-emerald-500/12 via-surface to-surface dark:from-emerald-500/15">
              <CardHeader>
                <div className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md">
                  <TrendingUp className="h-6 w-6" />
                </div>
                <CardTitle className="text-2xl">Dedicated ROI Wallet</CardTitle>
                <CardDescription>
                  Keep your plan returns separate, organized, and ready to withdraw
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-body">
                {[
                  "Mon–Fri payout schedule (no Saturday or Sunday accrual).",
                  "Returns credit directly into your ROI Wallet—never mixed with principal.",
                  "Withdraw straight to your BEP20 or TRC20 address whenever you choose.",
                ].map((point) => (
                  <div key={point} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{point}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="fintech-card-hover overflow-hidden border-amber-500/30 bg-gradient-to-br from-indigo-500/12 via-surface to-amber-500/12 dark:from-indigo-500/20 dark:to-amber-500/12">
              <CardHeader>
                <div className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-blue-600 to-amber-500 text-white shadow-md">
                  <Award className="h-6 w-6" />
                </div>
                <CardTitle className="text-2xl">7-Level Referral Wallet</CardTitle>
                <CardDescription>
                  Invite friends, grow your community, and earn across up to 7 levels
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-body">
                <p>
                  Every Royalty 7 member gets a personal referral link right after signup.
                  Track your direct invites and multi-level team growth live in your portal.
                </p>
                {activeReferralLevels.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activeReferralLevels.map((lvl) => (
                      <Badge key={lvl.level} variant="warning" className="font-mono-tabular">
                        L{lvl.level}: {Number(lvl.approved_percentage)}%
                      </Badge>
                    ))}
                  </div>
                )}
                <Button variant="outline" size="sm" asChild>
                  <Link href="/referral-programme">
                    Explore Refer &amp; Earn <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 6. Fast USDT Settlement Networks */}
      <section className="py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="space-y-2">
            <p className="font-royal text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-amber-400">
              Fast Crypto Payments
            </p>
            <h2 className="font-display text-3xl font-bold text-heading">
              Supported USDT Networks
            </h2>
            <p className="max-w-2xl text-sm text-body">
              Send and receive USDT quickly on the two most popular, low-fee networks—with automatic on-chain tracking.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <Card className="fintech-card-hover border-t-2 border-t-amber-500">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-xl bg-amber-500/15 p-2 text-amber-500">
                      <Network className="h-5 w-5" />
                    </div>
                    <CardTitle>{networks?.BEP20.name ?? "BNB Smart Chain (BEP20)"}</CardTitle>
                  </div>
                  <Badge variant="verified">Active</Badge>
                </div>
                <CardDescription>
                  Fast, low-fee USDT transfers on BNB Smart Chain
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <div className="flex justify-between border-b border-hairline pb-2">
                  <span className="text-muted">Currency</span>
                  <span className="font-semibold text-heading">USDT (BEP20)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Confirmations</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {networks?.BEP20.requiredConfirmations ?? 15} blocks
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="fintech-card-hover border-t-2 border-t-rose-500">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-xl bg-rose-500/15 p-2 text-rose-500">
                      <Network className="h-5 w-5" />
                    </div>
                    <CardTitle>{networks?.TRC20.name ?? "TRON Network (TRC20)"}</CardTitle>
                  </div>
                  <Badge variant="verified">Active</Badge>
                </div>
                <CardDescription>
                  Popular, reliable USDT transfers on the TRON network
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <div className="flex justify-between border-b border-hairline pb-2">
                  <span className="text-muted">Currency</span>
                  <span className="font-semibold text-heading">USDT (TRC20)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Confirmations</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {networks?.TRC20.requiredConfirmations ?? 19} blocks
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 7. Frequently Asked Questions */}
      <section className="bg-surface/60 py-20 border-b border-hairline">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center space-y-2">
            <p className="font-royal text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-amber-400">
              Questions &amp; Answers
            </p>
            <h2 className="font-display text-3xl font-bold text-heading">
              Clear Answers Before You Start
            </h2>
          </div>

          <div className="mt-10 divide-y divide-hairline rounded-2xl border border-hairline bg-surface shadow-md">
            {FAQS.map((item, idx) => (
              <details key={item.q} open={idx === 0} className="group p-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-semibold text-heading">
                  <span>{item.q}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-amber-500 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-body">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Bottom Conversion Banner */}
      <section className="py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="royal-banner overflow-hidden rounded-3xl border border-amber-400/30 px-6 py-14 text-center shadow-2xl sm:px-12 sm:py-16">
            <div className="relative mx-auto max-w-2xl space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/15 px-4 py-1 text-xs font-semibold text-amber-300">
                <Crown className="h-3.5 w-3.5" />
                <span className="font-royal tracking-wider">JOIN ROYALTY 7 TODAY</span>
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
                Ready to <span className="royalty-gold-text">Invest, Earn &amp; Grow</span>?
              </h2>
              <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
                Create your free Royalty 7 account in under a minute, unlock your dual
                ROI &amp; Referral wallets, and get started with USDT on BEP20 or TRC20.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
                <Button size="lg" variant="gold" asChild>
                  <Link href="/register">
                    Create Free Account <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  asChild
                >
                  <Link href="/login">Sign In to Portal</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
