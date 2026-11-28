import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  Globe2,
  Layers,
  Lock,
  QrCode,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { ExplainerMediaSection } from "@/components/home/explainer-media-section";
import { ProfitCalculator } from "@/components/home/profit-calculator";
import { NetworkBar } from "@/components/home/network-bar";
import { Button } from "@/components/ui/button";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "How quickly can I activate an investment plan?",
    a: "Under a minute. Register with your sponsor's referral code, deposit USDT over BNB Smart Chain (BEP-20), and activate any open plan immediately with self-service execution — no manual administrative approval required.",
  },
  {
    q: "How do the ROI Wallet and Referral Wallet stay separated?",
    a: "Royalty 7 maintains dedicated ledger sub-accounts: automated trading distributions credit directly to your ROI Wallet, while multi-tier team commissions credit directly to your Referral Wallet. You can withdraw from either wallet once you meet the 10 USDT minimum.",
  },
  {
    q: "When are weekday ROI distributions credited?",
    a: "Distributions run automatically Monday through Friday at 12:00 AM IST. No distributions accrue on Saturdays or Sundays, providing a structured and transparent schedule.",
  },
  {
    q: "Which blockchain network is supported for settlement?",
    a: "USDT exclusively on BNB Smart Chain (BEP-20). Our gateway derives unique deposit addresses with live QR codes and tracks 15-block on-chain confirmations automatically.",
  },
  {
    q: "Are investment returns guaranteed?",
    a: "No. Digital asset and commodity trading involves market risk and returns are never guaranteed. Please review each plan's disclosure document and our Risk Disclosure Statement prior to allocating funds.",
  },
];

const KEY_METRICS = [
  { value: "10 USDT", label: "Minimum Investment & Withdrawal" },
  { value: "12:00 AM", label: "Automated Mon–Fri IST Credits" },
  { value: "7 Levels", label: "Segregated Referral Ledger" },
  { value: "BEP-20", label: "BNB Smart Chain Verification" },
];

export default async function HomePage() {
  const { approvedProducts, networks, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* ============ 1. CORPORATE PAYNX-INSPIRED HERO ============ */}
      <section className="corp-hero-canvas overflow-x-clip border-b border-hairline">
        <div className="corp-grid-bg">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-20 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:pt-20 lg:pb-24">
            {/* Left Copy Column */}
            <div className="min-w-0 space-y-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="corp-pill">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#15803d] dark:bg-[#b8f22c]" />
                  Institutional USDT Platform
                </span>
                <span className="inline-flex items-center rounded-full border border-hairline bg-surface/80 px-3 py-1 font-mono-tabular text-[11px] font-semibold text-body backdrop-blur-xs">
                  BEP-20 · BSC Mainnet
                </span>
              </div>

              <h1 className="font-display text-4xl font-extrabold leading-[1.06] tracking-tight text-heading sm:text-5xl lg:text-[3.75rem]">
                Structured USDT Capital,{" "}
                <span className="corp-accent-text">Engineered for Clarity.</span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-body sm:text-lg">
                Deposit USDT via BEP-20, activate structured trading plans immediately, and track
                automated Monday–Friday distributions in your segregated{" "}
                <strong className="font-semibold text-heading">ROI Wallet</strong> alongside
                7-level network commissions in your{" "}
                <strong className="font-semibold text-heading">Referral Wallet</strong>.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Button size="lg" className="w-full sm:w-auto" asChild>
                  <Link href="/register">
                    Open Client Account <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="w-full sm:w-auto" asChild>
                  <Link href="/products">
                    Explore Investment Plans <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="ghost" className="w-full sm:w-auto" asChild>
                  <a href="#explainer">Watch Video &amp; Plan PDF</a>
                </Button>
              </div>

              {/* Clean Institutional Trust Highlights */}
              <ul className="flex flex-wrap gap-x-6 gap-y-2.5 pt-1 text-sm font-medium text-body">
                {[
                  "Start from 10 USDT",
                  "Crypto & Global Commodities Desk",
                  "Automated Mon–Fri Credits",
                ].map((item) => (
                  <li key={item} className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              {/* Verified BEP-20 Contract Bar */}
              <div className="min-w-0 pt-2">
                <NetworkBar
                  bep20Contract={
                    networks?.BEP20.contract ?? "0x55d398326f99059fF775485246999027B3197955"
                  }
                  bep20Confirmations={networks?.BEP20.requiredConfirmations ?? 15}
                />
              </div>
            </div>

            {/* Right Column: Paynx-Inspired Portfolio App Showcase */}
            <div className="relative mx-auto w-full max-w-[400px] min-w-0 lg:col-span-5 lg:max-w-[430px]">
              {/* Subtle Ambient Glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-[2.5rem] bg-[#b8f22c]/20 blur-3xl dark:bg-[#b8f22c]/12"
              />

              {/* Device / Executive Dashboard Card Frame */}
              <div className="paynx-obsidian-card relative overflow-hidden rounded-[2rem] p-3.5 sm:p-4">
                {/* Signature Paynx Luminous Lime Portfolio Card */}
                <div className="paynx-lime-card rounded-[1.5rem] p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0c1a08] text-xs font-bold text-[#c8fa4e]">
                        R7
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[#091a07]">Royalty 7 Client</p>
                        <p className="font-mono-tabular text-[10px] font-medium text-[#0d3116]/75">
                          BEP-20 Treasury
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0d2b14] px-2.5 py-1 text-[10px] font-semibold text-[#d5fa69]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#b8f22c]" />
                      Active Ledger
                    </span>
                  </div>

                  <div className="mt-5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0d3116]/75">
                      Total Portfolio Value
                    </p>
                    <p className="font-display font-mono-tabular mt-1 text-3xl font-extrabold tracking-tight text-[#091a07] sm:text-4xl">
                      $23,590<span className="text-xl font-bold opacity-65">.73</span>
                    </p>
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#14532d] px-2.5 py-0.5 text-[11px] font-semibold text-[#e2fb8a]">
                      <TrendingUp className="h-3 w-3" />
                      Mon–Fri Automated Settlement
                    </div>
                  </div>

                  {/* Paynx-Style 4 Dark Squircle Quick Action Tiles */}
                  <div className="mt-5 grid grid-cols-4 gap-2">
                    {[
                      { label: "Deposit", icon: ArrowDownToLine, href: "/dashboard/deposit" },
                      { label: "Invest", icon: TrendingUp, href: "/dashboard/investments" },
                      { label: "Withdraw", icon: ArrowUpFromLine, href: "/dashboard/withdraw" },
                      { label: "Team", icon: Users, href: "/dashboard/referrals" },
                    ].map((action) => (
                      <Link
                        key={action.label}
                        href={action.href}
                        className="group flex flex-col items-center gap-1.5 rounded-xl py-1 transition-transform hover:-translate-y-0.5"
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0e1b09] text-[#c8fa4e] shadow-sm transition-colors group-hover:bg-[#162a0f]">
                          <action.icon className="h-4 w-4" />
                        </span>
                        <span className="text-[11px] font-semibold text-[#0a2310]">
                          {action.label}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Lower Obsidian Wallet Split + Recent Activity Feed */}
                <div className="mt-3.5 space-y-3 px-1 pb-1">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-[#b8f22c]/14 bg-[#14220d] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#90a882]">
                        ROI Wallet
                      </p>
                      <p className="font-mono-tabular mt-1 text-base font-bold text-[#f2f8ea]">
                        $4,820.00
                      </p>
                      <p className="text-[10px] font-medium text-[#b8f22c]">Mon–Fri Profits</p>
                    </div>
                    <div className="rounded-2xl border border-[#b8f22c]/14 bg-[#14220d] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#90a882]">
                        Referral Wallet
                      </p>
                      <p className="font-mono-tabular mt-1 text-base font-bold text-[#f2f8ea]">
                        $1,640.73
                      </p>
                      <p className="text-[10px] font-medium text-[#86efac]">7-Level Rewards</p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#b8f22c]/10 bg-[#101c0a] p-3">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#e6f0de]">
                        Recent Ledger Activity
                      </span>
                      <span className="text-[10px] font-medium text-[#8ea580]">
                        Illustrative UI
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {[
                        {
                          title: "Midnight ROI Distribution",
                          meta: "12:00 AM IST · ROI Wallet",
                          amount: "+$175.00",
                          positive: true,
                        },
                        {
                          title: "Level-1 Referral Credit",
                          meta: "Team Network · Referral Wallet",
                          amount: "+$45.00",
                          positive: true,
                        },
                        {
                          title: "BEP-20 Settlement Payout",
                          meta: "Confirmed · BSC Mainnet",
                          amount: "-$450.00",
                          positive: false,
                        },
                      ].map((row) => (
                        <div
                          key={row.title}
                          className="flex items-center justify-between gap-2 border-t border-[#b8f22c]/8 pt-2.5 first:border-0 first:pt-0"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#182910] text-[#b8f22c]">
                              {row.positive ? (
                                <ArrowDownToLine className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpFromLine className="h-3.5 w-3.5 text-[#f2f8ea]" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-[#f2f8ea]">
                                {row.title}
                              </p>
                              <p className="truncate text-[10px] text-[#7f9471]">{row.meta}</p>
                            </div>
                          </div>
                          <span
                            className={`font-mono-tabular shrink-0 text-xs font-bold ${
                              row.positive ? "text-[#b8f22c]" : "text-[#e58478]"
                            }`}
                          >
                            {row.amount}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 2. INSTITUTIONAL METRIC STRIP ============ */}
      <section className="border-b border-hairline bg-surface">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-y divide-hairline sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {KEY_METRICS.map((item) => (
            <div key={item.label} className="px-5 py-6 sm:px-7 sm:py-7">
              <p className="font-display font-mono-tabular text-2xl font-extrabold text-heading sm:text-3xl">
                {item.value}
              </p>
              <p className="mt-1 text-xs font-medium text-muted sm:text-sm">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ============ 2B. EXPLAINER VIDEO & OFFICIAL PLAN PDF ============ */}
      <ExplainerMediaSection />

      {/* ============ 3. INTERACTIVE ESTIMATOR & CAPITAL FLOW ============ */}
      <section id="calculator" className="bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="corp-pill">Capital Modeling</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
              Transparent Allocation &amp;{" "}
              <span className="corp-accent-text">Settlement Flow</span>
            </h2>
            <p className="text-sm leading-relaxed text-body sm:text-base">
              Model illustrative weekday payouts and Level-1 referral commissions, and see how
              capital moves cleanly from BEP-20 deposit to segregated profit wallets.
            </p>
          </div>

          <div className="mt-10 grid items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <ProfitCalculator activeLevels={activeReferralLevels} />
            </div>

            {/* Structured 3-Step Capital Architecture */}
            <div className="min-w-0 space-y-4 lg:col-span-5">
              {[
                {
                  step: "01",
                  icon: QrCode,
                  title: "Deposit USDT via BEP-20",
                  desc: "Generate a dedicated BNB Smart Chain address with a live QR code. On-chain confirmations credit automatically to your Main Wallet.",
                },
                {
                  step: "02",
                  icon: Zap,
                  title: "Immediate Self-Service Activation",
                  desc: "Select an open USDT plan, review its disclosure terms, and deploy capital immediately with zero manual approval bottlenecks.",
                },
              ].map((item) => (
                <div key={item.step} className="fintech-card fintech-card-hover rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-bold text-[#166534] dark:text-[#b8f22c]">
                      STEP {item.step}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-subtle text-heading">
                      <item.icon className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                    </div>
                  </div>
                  <h3 className="font-display mt-3 text-lg font-bold text-heading">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-body">{item.desc}</p>
                </div>
              ))}

              <div className="grid grid-cols-2 gap-4">
                <div className="paynx-lime-card rounded-2xl p-5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0e1b09] text-[#c8fa4e]">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <p className="font-display mt-3 text-base font-bold text-[#091a07]">
                    ROI Wallet
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#0d3116]/80">
                    Mon–Fri 12:00 AM IST credits
                  </p>
                </div>
                <div className="paynx-obsidian-card rounded-2xl p-5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1c2f13] text-[#b8f22c]">
                    <Users className="h-4 w-4" />
                  </div>
                  <p className="font-display mt-3 text-base font-bold text-[#f2f8ea]">
                    Referral Wallet
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#9cb48e]">
                    7-level team commissions
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 4. INSTITUTIONAL TRADING DESK & MARKETS ============ */}
      <section className="corp-section-tint border-y border-hairline py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl space-y-3 text-center">
            <span className="corp-pill">Market Execution</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
              Capital Deployed Across{" "}
              <span className="corp-accent-text">Liquid Global Markets</span>
            </h2>
            <p className="text-sm leading-relaxed text-body sm:text-base">
              Allocated capital is managed across high-liquidity cryptocurrency pairs and
              international commodity instruments. Realized trading desk performance funds weekday
              client distributions.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="fintech-card fintech-card-hover min-w-0 rounded-3xl p-6 sm:p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0d2b14] text-[#b8f22c] dark:bg-[#b8f22c] dark:text-[#091a07]">
                <CandlestickChart className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-5 text-2xl font-bold text-heading">
                Digital Asset Markets
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Active desk strategies spanning major high-volume digital assets including Bitcoin,
                Ethereum, BNB, and top-tier Layer-1 liquidity pools operating 24/7.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {["BTC", "ETH", "BNB", "SOL", "XRP"].map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-hairline bg-subtle px-3 py-1 font-mono-tabular text-xs font-semibold text-heading"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="fintech-card fintech-card-hover min-w-0 rounded-3xl p-6 sm:p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0d2b14] text-[#b8f22c] dark:bg-[#b8f22c] dark:text-[#091a07]">
                <Globe2 className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-5 text-2xl font-bold text-heading">
                International Commodities
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Diversified exposure across global precious metals and energy benchmarks — helping
                counterbalance digital asset volatility with macro-linked liquidity.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {["GOLD", "SILVER", "CRUDE OIL", "NATURAL GAS"].map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-hairline bg-subtle px-3 py-1 font-mono-tabular text-xs font-semibold text-heading"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              ["01", "Allocate USDT", "Begin from 10 USDT via automated BEP-20 settlement."],
              ["02", "Active Desk Execution", "Diversified across crypto & international commodities."],
              ["03", "Weekday Settlements", "Net distributions credit Mon–Fri into your ROI Wallet."],
            ].map(([n, title, desc]) => (
              <div key={n} className="fintech-card min-w-0 rounded-2xl p-5">
                <span className="font-mono-tabular text-xs font-bold text-[#166534] dark:text-[#b8f22c]">
                  PHASE {n}
                </span>
                <p className="font-display mt-2 text-base font-bold text-heading">{title}</p>
                <p className="mt-1 text-sm text-body">{desc}</p>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-xs text-muted">
            Market participation entails volatility risk. Distributions depend on trading
            performance and are never guaranteed.
          </p>
        </div>
      </section>

      {/* ============ 5. DUAL-WALLET & 7-LEVEL ARCHITECTURE BENTO ============ */}
      <section className="bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="corp-pill">Platform Architecture</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
              Institutional Controls,{" "}
              <span className="corp-accent-text">Effortless Visibility</span>
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-12">
            {/* Dual Wallet Bento */}
            <div className="fintech-card min-w-0 rounded-3xl p-6 sm:p-8 md:col-span-7">
              <span className="corp-pill">Segregated Accounting</span>
              <h3 className="font-display mt-4 text-2xl font-bold text-heading sm:text-3xl">
                ROI Wallet &amp; Referral Wallet
              </h3>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-body">
                Keep investment distributions and network commissions cleanly separated inside a
                double-entry ledger. Request BEP-20 withdrawals from either wallet with full
                transaction auditability.
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4">
                <div className="rounded-2xl border border-hairline bg-subtle p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#166534] dark:text-[#b8f22c]">
                    ROI Wallet
                  </p>
                  <p className="font-display font-mono-tabular mt-1.5 text-2xl font-bold text-heading">
                    Mon–Fri
                  </p>
                  <p className="mt-0.5 text-xs text-muted">Automated weekday returns</p>
                </div>
                <div className="rounded-2xl border border-hairline bg-subtle p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#166534] dark:text-[#b8f22c]">
                    Referral Wallet
                  </p>
                  <p className="font-display font-mono-tabular mt-1.5 text-2xl font-bold text-heading">
                    7 Tiers
                  </p>
                  <p className="mt-0.5 text-xs text-muted">Multi-level team rewards</p>
                </div>
              </div>
            </div>

            {/* 7-Level Staircase Card (Paynx Obsidian + Lime Bars) */}
            <div className="paynx-obsidian-card flex min-w-0 flex-col justify-between rounded-3xl p-6 sm:p-8 md:col-span-5">
              <div>
                <span className="inline-flex items-center rounded-full bg-[#b8f22c]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#c8fa4e]">
                  7-Level Hierarchy
                </span>
                <h3 className="font-display mt-4 text-2xl font-bold text-white sm:text-3xl">
                  Structured Network Growth
                </h3>
                <p className="mt-2 text-sm text-[#9cb48e]">
                  Invite partners with your unique link and track multi-level commissions transparently.
                </p>
              </div>
              <div className="mt-8 flex items-end justify-between gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((lvl) => {
                  const found = activeReferralLevels.find((a) => a.level === lvl);
                  const heights = ["h-28", "h-24", "h-20", "h-16", "h-14", "h-12", "h-10"];
                  return (
                    <div key={lvl} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="font-mono-tabular text-[11px] font-bold text-[#c8fa4e]">
                        {found ? `${Number(found.approved_percentage)}%` : `L${lvl}`}
                      </span>
                      <div
                        className={`w-full rounded-t-lg bg-gradient-to-t from-[#3f7d20] to-[#b8f22c] ${heights[lvl - 1]}`}
                      />
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#9cb48e]">
                        L{lvl}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom 2 Feature Cards */}
            <div className="fintech-card fintech-card-hover min-w-0 rounded-2xl p-6 md:col-span-6">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <Layers className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-bold text-heading">
                    Immutable Double-Entry Ledger
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-body">
                    Every deposit, plan activation, daily credit, referral reward, and payout is
                    recorded permanently with auditable reference IDs.
                  </p>
                </div>
              </div>
            </div>

            <div className="fintech-card fintech-card-hover min-w-0 rounded-2xl p-6 md:col-span-6">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-bold text-heading">
                    Automated BEP-20 Payment Gateway
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-body">
                    Unique HD-derived deposit sessions with scannable QR codes, real-time block
                    confirmation tracking, and direct BscScan verification links.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 6. KEY OPERATING TERMS & RULES ============ */}
      <section className="corp-section-tint border-y border-hairline py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="corp-pill">Governance &amp; Rules</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
              Key Operating Terms
            </h2>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Wallet, label: "Minimum Investment", val: "10 USDT" },
              { icon: ArrowUpFromLine, label: "Minimum Withdrawal", val: "10 USDT" },
              { icon: Layers, label: "Withdrawal Steps", val: "Round Tens" },
              { icon: CalendarClock, label: "Daily ROI Settlement", val: "12:00 AM IST" },
            ].map((item) => (
              <div key={item.label} className="fintech-card min-w-0 rounded-2xl p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <item.icon className="h-5 w-5" />
                </div>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted">
                  {item.label}
                </p>
                <p className="font-display font-mono-tabular mt-1 text-2xl font-extrabold text-heading">
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          {/* Non-Refundable Principal Notice */}
          <div className="paynx-obsidian-card mt-6 flex flex-col gap-4 rounded-2xl p-6 sm:flex-row sm:items-center sm:gap-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#b8f22c] text-[#091a07]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-lg font-bold text-white">
                Principal Commitment Policy — Deposits Are Non-Refundable
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#a8bd9b]">
                Deposited capital is committed to active trading operations and cannot be withdrawn
                as principal. Only profits credited to your ROI Wallet and approved commissions in
                your Referral Wallet are eligible for withdrawal.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="fintech-card min-w-0 rounded-2xl p-6">
              <h3 className="font-display text-lg font-bold text-heading">
                Permitted Withdrawal Denominations
              </h3>
              <p className="mt-1 text-sm text-body">
                Withdrawals execute exclusively in standardized round-step increments:
              </p>
              <div className="mt-4 space-y-2 font-mono-tabular text-xs font-semibold">
                {[
                  [10, 20, 30, 40, 50, 60, 70, 80, 90],
                  [100, 200, 300, 400, 500, 600, 700, 800, 900],
                  [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000],
                ].map((row) => (
                  <div key={row[0]} className="flex flex-wrap gap-1.5">
                    {row.map((v) => (
                      <span
                        key={v}
                        className="rounded-lg border border-hairline bg-subtle px-2.5 py-1 text-heading"
                      >
                        {v.toLocaleString()}
                      </span>
                    ))}
                  </div>
                ))}
                <p className="pt-1 text-muted">…continuing in 10,000, 20,000 increments.</p>
              </div>
            </div>

            <div className="fintech-card min-w-0 rounded-2xl p-6">
              <h3 className="font-display text-lg font-bold text-heading">
                Automated Settlement Governance
              </h3>
              <ul className="mt-4 space-y-3 text-sm text-body">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                  <span>
                    <strong className="font-semibold text-heading">
                      Automated 12:00 AM IST credits:
                    </strong>{" "}
                    Weekday Mon–Fri ROI distributions settle automatically into your ROI Wallet.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                  <span>
                    <strong className="font-semibold text-heading">100% Net Payout:</strong>{" "}
                    Request any eligible denomination from your ROI or Referral Wallet for direct
                    BEP-20 settlement.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
                  <span>
                    <strong className="font-semibold text-heading">
                      Allowlisted Destination Security:
                    </strong>{" "}
                    Withdrawals route exclusively to user-verified BEP-20 addresses protected by
                    cooling-off safeguards.
                  </span>
                </li>
              </ul>
              <p className="mt-4 text-xs text-muted">
                Review complete specifications in our{" "}
                <Link
                  href="/terms"
                  className="font-semibold text-[#166534] underline-offset-4 hover:underline dark:text-[#b8f22c]"
                >
                  Terms &amp; Conditions
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 7. ACTIVE INVESTMENT PLANS ============ */}
      <section className="bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2.5">
              <span className="corp-pill">Structured Products</span>
              <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-[2.75rem]">
                Active USDT Investment Plans
              </h2>
            </div>
            <Button variant="outline" asChild>
              <Link href="/products">
                View All Plans <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-10">
            {approvedProducts.length === 0 ? (
              <div className="fintech-card flex flex-col items-start justify-between gap-6 rounded-3xl p-7 sm:flex-row sm:items-center sm:p-10">
                <div className="max-w-xl">
                  <span className="corp-pill">Upcoming Release</span>
                  <h3 className="font-display mt-3 text-2xl font-bold text-heading sm:text-3xl">
                    New Structured Plans Opening Soon
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-body sm:text-base">
                    Open your client account now so your BEP-20 deposit address, Member ID, and
                    7-level referral link are prepared ahead of the next allocation window.
                  </p>
                </div>
                <Button size="lg" className="w-full shrink-0 sm:w-auto" asChild>
                  <Link href="/register">
                    Register Early Access <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="fintech-card fintech-card-hover flex min-w-0 flex-col overflow-hidden rounded-3xl"
                  >
                    <div className="h-1.5 w-full bg-gradient-to-r from-[#166534] via-[#84cc16] to-[#b8f22c]" />
                    <div className="border-b border-hairline p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="corp-pill">Open · Instant Start</span>
                        <ShieldCheck className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                      </div>
                      <h3 className="font-display mt-4 text-xl font-bold text-heading">
                        {p.name}
                      </h3>
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-6 p-6">
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        {[
                          ["Minimum", `${formatUsdt(p.minimum_investment)} USDT`],
                          ["Maximum", `${formatUsdt(p.maximum_investment)} USDT`],
                          ["Duration", `${p.duration_days} Days`],
                          ["Schedule", "Mon–Fri"],
                        ].map(([k, v]) => (
                          <div key={k} className="rounded-xl border border-hairline bg-subtle p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              {k}
                            </p>
                            <p className="font-mono-tabular mt-0.5 text-sm font-bold text-heading">
                              {v}
                            </p>
                          </div>
                        ))}
                      </div>
                      <Button size="lg" className="w-full" asChild>
                        <Link href="/dashboard/investments">
                          Allocate in Portal <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============ 8. FAQ ============ */}
      <section className="corp-section-tint border-t border-hairline py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="space-y-3 text-center">
            <span className="corp-pill">Documentation</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl">
              Frequently Asked Questions
            </h2>
          </div>
          <div className="mt-10 space-y-3.5">
            {FAQS.map((f, i) => (
              <details
                key={f.q}
                open={i === 0}
                className="fintech-card group rounded-2xl p-5"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-bold text-heading">
                  {f.q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-body">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ============ 9. SIGNATURE PAYNX LIME EXECUTIVE CTA ============ */}
      <section className="bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="paynx-lime-card relative overflow-hidden rounded-[2rem] p-8 text-center sm:p-14">
            <div className="mx-auto max-w-2xl">
              <span className="inline-flex items-center rounded-full bg-[#0d2b14] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#d5fa69]">
                Client Onboarding
              </span>
              <h2 className="font-display mt-4 text-3xl font-extrabold tracking-tight text-[#091a07] sm:text-5xl">
                Begin Managing Your USDT Portfolio Today.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm font-medium leading-relaxed text-[#0d3116]/85 sm:text-base">
                Open your client account in under a minute to access automated BEP-20 deposits,
                weekday ROI settlements, and 7-level referral tracking.
              </p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#0a1d08] px-7 text-sm font-semibold text-[#d5fa69] shadow-sm transition-all hover:bg-[#132f0f] sm:text-base"
                >
                  Open Free Client Account <ArrowUpRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#0a1d08]/25 bg-white/75 px-7 text-sm font-semibold text-[#091a07] transition-all hover:bg-white sm:text-base"
                >
                  Client Sign In
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky mobile CTA */}
      <div className="h-20 sm:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/95 px-4 py-3 backdrop-blur-xl sm:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold text-heading">Start from 10 USDT</p>
            <p className="text-[11px] text-muted">Mon–Fri credits · 7-level ledger</p>
          </div>
          <Button size="sm" asChild>
            <Link href="/register">
              Open Account <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
