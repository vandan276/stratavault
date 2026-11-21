import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ChevronDown, Rocket, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { ProfitCalculator } from "@/components/home/profit-calculator";
import { NetworkBar } from "@/components/home/network-bar";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

const TICKER_TOP = [
  "👑 ROYALTY 7",
  "💰 INVEST",
  "📈 EARN",
  "🚀 GROW",
  "⚡ INSTANT PLAN START",
  "🗓️ MON–FRI PAYOUTS",
  "💎 ROI WALLET",
];

const TICKER_BOTTOM = [
  "🪙 USDT BEP20 LIVE",
  "⚡ USDT TRC20 LIVE",
  "🤝 7-LEVEL TEAM BONUS",
  "🎁 REFERRAL WALLET",
  "🔥 ZERO WAITING",
  "✨ 100% LIVE TRACKING",
];

const FAQS = [
  {
    q: "How fast can I start?",
    a: "Under a minute. Sign up with your referral code, deposit USDT on BEP20 or TRC20, and activate any open plan instantly — no verification or manual approval required.",
  },
  {
    q: "What are the ROI Wallet and Referral Wallet?",
    a: "Two separate wallets so your money stays crystal clear: plan returns land in your ROI Wallet, and team bonuses land in your Referral Wallet. Withdraw from either anytime.",
  },
  {
    q: "When do payouts happen?",
    a: "Monday to Friday only. No interest accrues on Saturdays or Sundays — clean, simple, and predictable.",
  },
  {
    q: "Which networks are supported?",
    a: "USDT on BNB Smart Chain (BEP20) and TRON (TRC20). Low fees, fast confirmations, tracked automatically with live QR codes.",
  },
  {
    q: "Are returns guaranteed?",
    a: "No. Crypto involves market risk and returns are never guaranteed. Please review each plan's terms and our Risk Disclosure before investing.",
  },
];

export default async function HomePage() {
  const { approvedProducts, networks, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* ============ 1. VIRAL MEME-COIN HERO ============ */}
      <section className="meme-hero overflow-x-clip">
        <div className="meme-dots">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pt-8 pb-12 sm:gap-12 sm:px-6 sm:pt-12 sm:pb-16 lg:grid-cols-12 lg:px-8 lg:pt-16 lg:pb-24">
            <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-7">
              <div className="flex flex-wrap gap-2">
                <span className="meme-sticker bg-yellow-300 text-[#0a0a14]">👑 ROYALTY 7</span>
                <span className="meme-sticker bg-emerald-300 text-[#0a0a14]">🟢 BEP20 + TRC20 LIVE</span>
                <span className="meme-sticker bg-pink-300 text-[#0a0a14]">⚡ 1-CLICK START</span>
              </div>

              <h1 className="font-display text-[2.3rem] font-extrabold leading-[1.02] tracking-tight text-heading sm:text-5xl md:text-6xl lg:text-[4.6rem] lg:leading-[0.94]">
                Stack Your USDT.
                <br />
                <span className="meme-gradient-text">Earn Mon–Fri.</span>
                <br />
                <span className="meme-stroke">Rule Like Royalty.</span>
              </h1>

              <p className="max-w-xl text-base font-semibold leading-relaxed text-body sm:text-lg">
                Deposit USDT, tap <strong className="text-heading">Invest</strong>, and watch your{" "}
                <span className="inline-block rounded-lg border border-[#0a0a14] bg-emerald-200 px-2 py-0.5 font-extrabold text-[#0a0a14]">
                  ROI Wallet
                </span>{" "}
                grow weekdays while your{" "}
                <span className="inline-block rounded-lg border border-[#0a0a14] bg-violet-200 px-2 py-0.5 font-extrabold text-[#0a0a14]">
                  7-Level Team
                </span>{" "}
                fills your Referral Wallet.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                <Link
                  href="/register"
                  className="meme-btn meme-btn-yellow w-full justify-center text-sm sm:w-auto sm:text-base"
                >
                  <Rocket className="h-5 w-5" /> Launch Free Account
                </Link>
                <div className="grid grid-cols-2 gap-3 sm:contents">
                  <a
                    href="#calculator"
                    className="meme-btn meme-btn-purple justify-center px-4 text-sm sm:px-6 sm:text-base"
                  >
                    🧮 Calculator
                  </a>
                  <Link
                    href="/products"
                    className="meme-btn meme-btn-white justify-center px-4 text-sm sm:px-6 sm:text-base"
                  >
                    Plans <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              {/* Quick trust highlights */}
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-heading">
                {[
                  "Start from 10 USDT",
                  "Crypto + Commodities trading",
                  "Mon–Fri profit credits",
                ].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[11px] text-white">
                      ✓
                    </span>
                    {t}
                  </li>
                ))}
              </ul>

              {/* Classic Meme-Coin Contract Copier Bar */}
              <div className="min-w-0 pt-1 sm:pt-2">
                <NetworkBar
                  bep20Contract={
                    networks?.BEP20.contract ?? "0x55d398326f99059fF775485246999027B3197955"
                  }
                  trc20Contract={
                    networks?.TRC20.contract ?? "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
                  }
                  bep20Confirmations={networks?.BEP20.requiredConfirmations ?? 15}
                  trc20Confirmations={networks?.TRC20.requiredConfirmations ?? 19}
                />
              </div>
            </div>

            {/* Shiny 3D Gold-Rimmed Mascot Stage */}
            <div className="relative mx-auto flex w-full max-w-sm min-w-0 items-center justify-center overflow-visible py-12 sm:max-w-md sm:py-10 lg:col-span-5 lg:max-w-none">
              {/* Comic Starburst SVG behind mascot */}
              <svg
                aria-hidden="true"
                viewBox="0 0 240 240"
                className="meme-spin-slow pointer-events-none absolute h-[250px] w-[250px] text-yellow-300/75 dark:text-amber-400/25 sm:h-[360px] sm:w-[360px] lg:h-[400px] lg:w-[400px]"
              >
                <polygon
                  fill="currentColor"
                  points="120,4 140,46 184,22 178,68 228,68 198,104 236,130 194,144 214,188 168,176 164,226 128,194 100,234 90,188 44,208 58,162 12,158 46,124 14,90 62,84 52,36 96,54"
                />
              </svg>

              {/* Floating Orbit Stickers */}
              <span
                className="meme-sticker meme-bounce absolute left-1 top-1 z-20 bg-emerald-300 text-[#0a0a14] sm:left-0 sm:top-4"
                style={{ animationDelay: "0.2s" }}
              >
                💚 ROI WALLET
              </span>
              <span
                className="meme-sticker meme-bounce absolute right-1 top-2 z-20 bg-pink-300 text-[#0a0a14] sm:right-0 sm:top-10"
                style={{ animationDelay: "0.9s" }}
              >
                🔥 INSTANT START
              </span>
              <span
                className="meme-sticker meme-bounce absolute bottom-2 left-1 z-20 bg-violet-400 text-white sm:bottom-6 sm:left-2"
                style={{ animationDelay: "0.5s" }}
              >
                🤝 7 LEVELS
              </span>
              <span
                className="meme-sticker meme-bounce absolute bottom-1 right-1 z-20 bg-yellow-300 text-[#0a0a14] sm:bottom-2 sm:right-2"
                style={{ animationDelay: "1.3s" }}
              >
                🗓️ MON–FRI
              </span>

              {/* Main Glossy Coin Card */}
              <div className="meme-bounce relative z-10 max-w-full">
                <div className="meme-card r7-coin-sheen relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-white via-yellow-50 to-violet-50 p-6 sm:rounded-[2.6rem] sm:p-10 dark:from-[#0f1330] dark:via-[#151238] dark:to-[#1d1633]">
                  <RoyaltyLogo priority className="h-36 w-auto sm:h-52 lg:h-60" />
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <span className="rounded-full border-2 border-[#0a0a14] bg-yellow-300 px-3 py-1 font-mono-tabular text-[11px] font-extrabold text-[#0a0a14] sm:text-xs">
                      INVEST • EARN • GROW
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 2. ICONIC X-CROSSED DOUBLE MARQUEE RIBBONS ============ */}
      <div className="relative overflow-x-clip bg-canvas py-4 sm:py-6">
        <div className="-mx-6 -rotate-1 overflow-hidden border-y-2 border-[#0a0a14] bg-yellow-300 py-2.5 text-[#0a0a14] shadow-md sm:py-3 dark:border-amber-400/70">
          <div className="meme-marquee-track font-display text-sm font-extrabold tracking-wide sm:text-lg">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-8 pr-8 sm:gap-10 sm:pr-10">
                {TICKER_TOP.map((t) => (
                  <span key={t + i}>{t}</span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="-mx-6 -mt-1 rotate-1 overflow-hidden border-y-2 border-[#0a0a14] bg-violet-600 py-2.5 text-white shadow-md sm:py-3 dark:border-amber-400/70">
          <div className="meme-marquee-reverse font-display text-sm font-extrabold tracking-wide sm:text-lg">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-8 pr-8 sm:gap-10 sm:pr-10">
                {TICKER_BOTTOM.map((t) => (
                  <span key={t + i}>{t}</span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ============ 3. INTERACTIVE LIVE CALCULATOR + MONEY FLOW ============ */}
      <section id="calculator" className="bg-canvas py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="meme-sticker bg-pink-300 text-[#0a0a14]">
              <Sparkles className="h-3.5 w-3.5" /> PLAY WITH THE NUMBERS
            </span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
              See How <span className="meme-gradient-text">Royalty 7</span> Flows
            </h2>
            <p className="text-sm font-medium text-body sm:text-base">
              Slide the estimator below to preview weekday payouts and team bonuses in real time.
            </p>
          </div>

          <div className="mt-8 grid items-center gap-6 sm:mt-12 sm:gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <ProfitCalculator activeLevels={activeReferralLevels} />
            </div>

            {/* Visual Money Flow Stack */}
            <div className="min-w-0 space-y-4 lg:col-span-5">
              <div className="meme-card bg-sky-200 p-5 text-[#0a0a14] dark:bg-[#101c3a] dark:text-white">
                <div className="flex items-center justify-between">
                  <span className="rounded-full border-2 border-[#0a0a14] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#0a0a14]">
                    STEP 1
                  </span>
                  <span className="text-2xl">🪙</span>
                </div>
                <h3 className="font-display mt-2 text-xl font-extrabold">
                  Deposit USDT (BEP20 or TRC20)
                </h3>
                <p className="mt-1 text-sm font-medium opacity-85">
                  Scan your live QR code. Confirmations update automatically into your Main Wallet.
                </p>
              </div>

              <div className="flex justify-center">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#0a0a14] bg-yellow-300 text-[#0a0a14]">
                  <ArrowDown className="h-5 w-5" />
                </span>
              </div>

              <div className="meme-card bg-yellow-200 p-5 text-[#0a0a14] dark:bg-[#231e0e] dark:text-white">
                <div className="flex items-center justify-between">
                  <span className="rounded-full border-2 border-[#0a0a14] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#0a0a14]">
                    STEP 2
                  </span>
                  <span className="text-2xl">⚡</span>
                </div>
                <h3 className="font-display mt-2 text-xl font-extrabold">
                  Tap Invest — Instant Activation
                </h3>
                <p className="mt-1 text-sm font-medium opacity-85">
                  Zero waiting for manual approval. Your plan starts running immediately.
                </p>
              </div>

              <div className="flex justify-center">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#0a0a14] bg-emerald-300 text-[#0a0a14]">
                  <ArrowDown className="h-5 w-5" />
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="meme-card bg-emerald-300 p-4 text-[#0a0a14]">
                  <p className="text-2xl">💎</p>
                  <p className="font-display mt-1 text-lg font-extrabold">ROI Wallet</p>
                  <p className="mt-0.5 text-xs font-bold">Mon–Fri returns</p>
                </div>
                <div className="meme-card bg-violet-500 p-4 text-white">
                  <p className="text-2xl">🎁</p>
                  <p className="font-display mt-1 text-lg font-extrabold">Referral Wallet</p>
                  <p className="mt-0.5 text-xs font-bold text-violet-100">7-Level rewards</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 3B. WHERE YOUR RETURNS COME FROM ============ */}
      <section className="meme-hero border-y-2 border-[#0a0a14] py-14 sm:py-20 dark:border-amber-400/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl space-y-3 text-center">
            <span className="meme-sticker bg-emerald-300 text-[#0a0a14]">📈 HOW RETURNS ARE MADE</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
              Your USDT Goes to <span className="meme-gradient-text">Work in Real Markets</span>
            </h2>
            <p className="text-sm font-medium text-body sm:text-base">
              Your investment is put to work by our trading desk in crypto and international commodity
              markets. Profits from that trading are what pay your Mon–Fri returns.
            </p>
          </div>

          <div className="mt-8 grid gap-5 sm:mt-12 sm:gap-6 md:grid-cols-2">
            <div className="meme-card min-w-0 bg-yellow-200 p-5 text-[#0a0a14] sm:p-7 dark:bg-[#221d0c] dark:text-white">
              <div className="text-3xl">🪙</div>
              <h3 className="font-display mt-3 text-2xl font-extrabold">Crypto Trading</h3>
              <p className="mt-2 text-sm font-semibold opacity-85">
                Active trading in major digital assets like Bitcoin, Ethereum, BNB and other liquid coins —
                capturing price moves around the clock.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {["BTC", "ETH", "BNB", "SOL", "XRP"].map((t) => (
                  <span key={t} className="rounded-full border-2 border-[#0a0a14] bg-white px-3 py-0.5 font-mono-tabular text-xs font-extrabold text-[#0a0a14]">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="meme-card min-w-0 bg-sky-200 p-5 text-[#0a0a14] sm:p-7 dark:bg-[#101c3a] dark:text-white">
              <div className="text-3xl">🛢️</div>
              <h3 className="font-display mt-3 text-2xl font-extrabold">International Commodities</h3>
              <p className="mt-2 text-sm font-semibold opacity-85">
                Trading global commodity markets such as gold, silver and crude oil — real-world assets that
                help balance crypto price swings.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {["GOLD", "SILVER", "CRUDE OIL", "NATURAL GAS"].map((t) => (
                  <span key={t} className="rounded-full border-2 border-[#0a0a14] bg-white px-3 py-0.5 font-mono-tabular text-xs font-extrabold text-[#0a0a14]">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              ["1", "💵", "You invest USDT", "Start from just 10 USDT."],
              ["2", "📊", "We trade the markets", "Crypto + international commodities."],
              ["3", "💎", "Profits pay your returns", "Credited Mon–Fri to your ROI Wallet."],
            ].map(([n, icon, title, desc]) => (
              <div key={n} className="meme-card min-w-0 bg-white p-5 dark:bg-[#0d1024]">
                <div className="flex items-center justify-between">
                  <span className="rounded-full border-2 border-[#0a0a14] bg-yellow-300 px-2.5 py-0.5 text-xs font-extrabold text-[#0a0a14]">
                    STEP {n}
                  </span>
                  <span className="text-2xl">{icon}</span>
                </div>
                <p className="font-display mt-3 text-lg font-extrabold text-heading">{title}</p>
                <p className="mt-1 text-sm font-medium text-body">{desc}</p>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-xs text-muted">
            Trading involves market risk. Returns depend on trading performance and are not guaranteed.
          </p>
        </div>
      </section>

      {/* ============ 3C. KEY TERMS ============ */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="meme-sticker bg-pink-300 text-[#0a0a14]">📜 SIMPLE TERMS</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
              Key Terms &amp; Conditions
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:mt-12 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["💰", "Minimum Investment", "10 USDT", "bg-emerald-200"],
              ["🏧", "Minimum Withdrawal", "10 USDT", "bg-yellow-200"],
              ["🔢", "Withdrawal Steps", "In tens", "bg-sky-200"],
              ["🌙", "Daily ROI Payout", "12:00 AM", "bg-pink-200"],
            ].map(([icon, label, val, bg]) => (
              <div key={label} className={`meme-card min-w-0 p-5 text-[#0a0a14] ${bg}`}>
                <div className="text-3xl">{icon}</div>
                <p className="mt-2 text-xs font-extrabold uppercase tracking-wider opacity-75">{label}</p>
                <p className="font-display mt-1 text-3xl font-extrabold">{val}</p>
              </div>
            ))}
          </div>

          <div className="meme-card mt-6 flex flex-col gap-3 bg-violet-600 p-5 text-white sm:flex-row sm:items-center sm:gap-5 sm:p-6">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#0a0a14] bg-yellow-300 text-2xl">
              🔐
            </div>
            <div className="min-w-0">
              <p className="font-display text-xl font-extrabold">Deposits are non-refundable</p>
              <p className="mt-1 text-sm font-medium text-violet-100">
                Your deposit is committed to the trading program and can&apos;t be withdrawn. Only the
                profits you earn — in your ROI Wallet and Referral Wallet — are withdrawable.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="meme-card min-w-0 bg-white p-5 sm:p-6 dark:bg-[#0d1024]">
              <h3 className="font-display text-xl font-extrabold text-heading">Allowed withdrawal amounts</h3>
              <p className="mt-1 text-sm text-body">
                Withdrawals are made in round steps only:
              </p>
              <div className="mt-3 space-y-2 font-mono-tabular text-xs font-bold">
                {[
                  [10, 20, 30, 40, 50, 60, 70, 80, 90],
                  [100, 200, 300, 400, 500, 600, 700, 800, 900],
                  [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000],
                ].map((row) => (
                  <div key={row[0]} className="flex flex-wrap gap-1.5">
                    {row.map((v) => (
                      <span key={v} className="rounded-md border border-hairline bg-subtle px-2 py-0.5 text-heading">
                        {v.toLocaleString()}
                      </span>
                    ))}
                  </div>
                ))}
                <p className="text-muted">…then 10,000, 20,000 and so on.</p>
              </div>
            </div>

            <div className="meme-card min-w-0 bg-white p-5 sm:p-6 dark:bg-[#0d1024]">
              <h3 className="font-display text-xl font-extrabold text-heading">How profit payouts work</h3>
              <ul className="mt-3 space-y-2.5 text-sm text-body">
                <li className="flex items-start gap-2.5">
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400">✓</span>
                  <span>
                    <strong className="text-heading">Automatic 12:00 AM IST credits:</strong> Daily
                    Mon–Fri ROI profits land straight in your ROI Wallet every night at midnight.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400">✓</span>
                  <span>
                    <strong className="text-heading">Full profit payout:</strong> Request any allowed
                    step from your ROI or Referral Wallet and receive the full amount directly on
                    BEP20 or TRC20.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400">✓</span>
                  <span>
                    <strong className="text-heading">Simple weekday schedule:</strong> Profits accrue
                    Monday through Friday with clear tracking inside your dashboard.
                  </span>
                </li>
              </ul>
              <p className="mt-3 text-xs text-muted">
                Full details in our <Link href="/terms" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">Terms &amp; Conditions</Link>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 4. COLORFUL BENTO TOKENOMICS / MECHANICS GRID ============ */}
      <section className="meme-hero border-y-2 border-[#0a0a14] py-14 sm:py-20 dark:border-amber-400/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <span className="meme-sticker bg-yellow-300 text-[#0a0a14]">✨ PLATFORM PERKS</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
              Everything Built to <span className="meme-gradient-text">Pop &amp; Perform</span>
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:mt-12 sm:gap-6 md:grid-cols-12">
            {/* Big Emerald ROI Bento */}
            <div className="meme-card min-w-0 bg-emerald-200 p-5 text-[#0a0a14] sm:p-7 md:col-span-7 dark:bg-[#0d221c] dark:text-white">
              <span className="rounded-full border-2 border-[#0a0a14] bg-white px-3 py-1 text-xs font-extrabold text-[#0a0a14]">
                💎 DUAL WALLET SYSTEM
              </span>
              <h3 className="font-display mt-4 text-2xl font-extrabold sm:text-3xl">
                ROI Wallet + Referral Wallet
              </h3>
              <p className="mt-2 max-w-lg text-sm font-semibold opacity-85">
                Never mix up your profits and team commissions. Track both live and withdraw
                directly to your BEP20 or TRC20 address whenever you want.
              </p>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-6">
                <div className="rounded-2xl border-2 border-[#0a0a14] bg-white p-3 text-[#0a0a14] sm:p-4">
                  <p className="text-[11px] font-extrabold uppercase text-emerald-700 sm:text-xs">ROI Wallet</p>
                  <p className="font-mono-tabular mt-1 text-xl font-extrabold sm:text-2xl">Mon–Fri</p>
                  <p className="text-[11px] font-semibold text-slate-600 sm:text-xs">Weekday returns</p>
                </div>
                <div className="rounded-2xl border-2 border-[#0a0a14] bg-white p-3 text-[#0a0a14] sm:p-4">
                  <p className="text-[11px] font-extrabold uppercase text-violet-700 sm:text-xs">Referral Wallet</p>
                  <p className="font-mono-tabular mt-1 text-xl font-extrabold sm:text-2xl">7 Tiers</p>
                  <p className="text-[11px] font-semibold text-slate-600 sm:text-xs">Team bonuses</p>
                </div>
              </div>
            </div>

            {/* Electric Violet 7-Level Staircase Bento */}
            <div className="meme-card flex min-w-0 flex-col justify-between bg-violet-600 p-5 text-white sm:p-7 md:col-span-5">
              <div>
                <span className="rounded-full border-2 border-[#0a0a14] bg-yellow-300 px-3 py-1 text-xs font-extrabold text-[#0a0a14]">
                  🤝 7-LEVEL LADDER
                </span>
                <h3 className="font-display mt-4 text-2xl font-extrabold sm:text-3xl">
                  Grow Your Squad, Stack Bonuses
                </h3>
                <p className="mt-2 text-sm font-medium text-violet-100">
                  Share your link and earn across up to 7 levels deep.
                </p>
              </div>
              <div className="mt-6 flex items-end justify-between gap-1.5 pt-2 sm:gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((lvl) => {
                  const found = activeReferralLevels.find((a) => a.level === lvl);
                  const heights = ["h-28", "h-24", "h-20", "h-16", "h-14", "h-12", "h-10"];
                  return (
                    <div key={lvl} className="flex flex-1 flex-col items-center gap-1">
                      <span className="font-mono-tabular text-[11px] font-extrabold text-yellow-300">
                        {found ? `${Number(found.approved_percentage)}%` : "★"}
                      </span>
                      <div
                        className={`w-full rounded-t-xl border-2 border-[#0a0a14] bg-yellow-300 ${heights[lvl - 1]}`}
                      />
                      <span className="text-[11px] font-extrabold">L{lvl}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom 2 Wide Pastel Tiles */}
            <div className="meme-card min-w-0 bg-yellow-200 p-5 text-[#0a0a14] sm:p-6 md:col-span-6 dark:bg-[#221d0c] dark:text-white">
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#0a0a14] bg-white text-2xl sm:h-14 sm:w-14 sm:text-3xl">
                  ⚡
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-extrabold sm:text-2xl">1-Click Instant Plans</h3>
                  <p className="mt-1 text-sm font-semibold opacity-85">
                    Pick any open plan, enter your USDT amount, and activate immediately—zero manual admin wait.
                  </p>
                </div>
              </div>
            </div>

            <div className="meme-card min-w-0 bg-pink-200 p-5 text-[#0a0a14] sm:p-6 md:col-span-6 dark:bg-[#241020] dark:text-white">
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#0a0a14] bg-white text-2xl sm:h-14 sm:w-14 sm:text-3xl">
                  📲
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-extrabold sm:text-2xl">Live QR USDT Gateway</h3>
                  <p className="mt-1 text-sm font-semibold opacity-85">
                    Scan &amp; send USDT on BEP20 or TRC20 with automatic blockchain confirmation tracking.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 5. HOT OPEN PLANS ============ */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <span className="meme-sticker bg-emerald-300 text-[#0a0a14]">🔥 HOT PLANS</span>
              <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
                Pick a Plan. Hit Invest.
              </h2>
            </div>
            <Link href="/products" className="meme-btn meme-btn-white w-full justify-center sm:w-auto">
              All Plans <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 sm:mt-12">
            {approvedProducts.length === 0 ? (
              <div className="meme-card flex flex-col items-start justify-between gap-6 bg-yellow-200 p-6 sm:flex-row sm:items-center sm:p-8 dark:bg-[#141526]">
                <div>
                  <p className="font-display text-2xl font-extrabold text-[#0a0a14] sm:text-3xl dark:text-white">
                    🚀 New plans dropping soon!
                  </p>
                  <p className="mt-2 text-sm font-semibold text-[#0a0a14]/80 sm:text-base dark:text-slate-300">
                    Create your free account now so your wallet &amp; referral link are ready first.
                  </p>
                </div>
                <Link href="/register" className="meme-btn meme-btn-purple w-full justify-center sm:w-auto">
                  Get Early Access <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <div className="grid gap-6 sm:gap-8 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((p, idx) => {
                  const heads = ["bg-yellow-300", "bg-violet-400", "bg-emerald-300", "bg-pink-300"];
                  return (
                    <div key={p.id} className="meme-card flex min-w-0 flex-col overflow-hidden">
                      <div
                        className={`border-b-2 border-[#0a0a14] p-5 text-[#0a0a14] sm:p-6 ${heads[idx % heads.length]}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="rounded-full border-2 border-[#0a0a14] bg-white px-3 py-0.5 text-xs font-extrabold">
                            OPEN NOW
                          </span>
                          <span className="text-2xl">🔥</span>
                        </div>
                        <h3 className="font-display mt-3 text-xl font-extrabold sm:text-2xl">{p.name}</h3>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-5 p-5 sm:p-6">
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          {[
                            ["Min", `${formatUsdt(p.minimum_investment)} USDT`],
                            ["Max", `${formatUsdt(p.maximum_investment)} USDT`],
                            ["Days", `${p.duration_days}`],
                            ["Payout", "Mon–Fri"],
                          ].map(([k, v]) => (
                            <div key={k} className="rounded-xl border-2 border-hairline bg-subtle p-3">
                              <p className="text-xs font-bold uppercase text-muted">{k}</p>
                              <p className="font-mono-tabular font-extrabold text-heading">{v}</p>
                            </div>
                          ))}
                        </div>
                        <Link
                          href="/dashboard/investments"
                          className="meme-btn meme-btn-yellow justify-center"
                        >
                          Invest Now <Rocket className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============ 6. FAQ ============ */}
      <section className="meme-hero border-t-2 border-[#0a0a14] py-14 sm:py-20 dark:border-amber-400/60">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="space-y-2 text-center">
            <span className="meme-sticker bg-sky-200 text-[#0a0a14]">💬 QUICK ANSWERS</span>
            <h2 className="font-display text-3xl font-extrabold text-heading sm:text-4xl lg:text-5xl">
              Got Questions? 🤔
            </h2>
          </div>
          <div className="mt-8 space-y-4 sm:mt-10">
            {FAQS.map((f, i) => (
              <details key={f.q} open={i === 0} className="meme-card group p-4 sm:p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-extrabold text-heading sm:text-lg">
                  {f.q}
                  <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm font-medium leading-relaxed text-body">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ============ 7. STARBURST FINAL CTA ============ */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="meme-card relative overflow-hidden bg-yellow-300 p-7 text-center text-[#0a0a14] sm:p-14 dark:bg-yellow-300">
            <Image
              src="/royalty7-mark.png"
              alt="Royalty 7"
              width={120}
              height={120}
              className="meme-bounce mx-auto h-20 w-20 object-contain sm:h-24 sm:w-24"
            />
            <h2 className="font-display mt-4 text-3xl font-extrabold sm:text-5xl">
              Ready to Join the Royalty? 👑
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-base font-semibold sm:text-lg">
              Free account. Instant plans. Mon–Fri payouts. 7-Level team rewards. Let&apos;s go!
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:mt-7 sm:flex-row sm:flex-wrap sm:gap-4">
              <Link href="/register" className="meme-btn meme-btn-purple w-full justify-center text-base sm:w-auto">
                <Rocket className="h-5 w-5" /> Create Free Account
              </Link>
              <Link href="/login" className="meme-btn meme-btn-white w-full justify-center text-base sm:w-auto">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
      {/* Sticky mobile CTA */}
      <div className="h-20 sm:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#0a0a14] bg-white/95 px-4 py-3 backdrop-blur-md sm:hidden dark:border-amber-400/60 dark:bg-[#05060f]/95">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-extrabold text-heading">Start from 10 USDT</p>
            <p className="text-[11px] font-medium text-muted">Mon–Fri profits · 7-level rewards</p>
          </div>
          <Link href="/register" className="meme-btn meme-btn-yellow shrink-0 !px-4 !py-2 !text-sm">
            <Rocket className="h-4 w-4" /> Join Free
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}
