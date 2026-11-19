import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronDown, Rocket, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

const TICKER = [
  "👑 ROYALTY 7",
  "💰 INVEST",
  "📈 EARN",
  "🚀 GROW",
  "⚡ INSTANT PLAN START",
  "🗓️ MON–FRI PAYOUTS",
  "🪙 USDT BEP20 + TRC20",
  "🤝 7-LEVEL REWARDS",
  "💎 ROI WALLET",
  "🎁 REFERRAL WALLET",
];

const FAQS = [
  {
    q: "How fast can I start?",
    a: "Under a minute. Sign up, verify your email, deposit USDT on BEP20 or TRC20, and activate any open plan instantly — no waiting for approval.",
  },
  {
    q: "What are the ROI Wallet and Referral Wallet?",
    a: "Two separate wallets so your money stays crystal clear: plan returns land in your ROI Wallet, team bonuses land in your Referral Wallet. Withdraw from either anytime.",
  },
  {
    q: "When do payouts happen?",
    a: "Monday to Friday only. No interest on Saturday or Sunday — simple and predictable.",
  },
  {
    q: "Which networks are supported?",
    a: "USDT on BNB Smart Chain (BEP20) and TRON (TRC20). Low fees, fast confirmations, tracked automatically.",
  },
  {
    q: "Are returns guaranteed?",
    a: "No. Crypto carries market risk and returns are never guaranteed. Please read each plan's terms and our Risk Disclosure first.",
  },
];

export default async function HomePage() {
  const { approvedProducts, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* ============ HERO ============ */}
      <section className="meme-hero overflow-hidden border-b-2 border-[#0a0a14] dark:border-amber-400/60">
        <div className="meme-dots">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
            <div className="space-y-7 lg:col-span-7">
              <div className="flex flex-wrap gap-2.5">
                <span className="meme-sticker bg-yellow-300 text-[#0a0a14]">👑 ROYALTY 7</span>
                <span className="meme-sticker bg-emerald-300 text-[#0a0a14]">🟢 LIVE NOW</span>
                <span className="meme-sticker bg-pink-300 text-[#0a0a14]">⚡ INSTANT START</span>
              </div>

              <h1 className="font-display text-5xl font-extrabold leading-[0.95] tracking-tight text-heading sm:text-6xl lg:text-7xl">
                Stack Your USDT.
                <br />
                <span className="meme-gradient-text">Earn Every Weekday.</span>
                <br />
                <span className="meme-stroke">Grow Like Royalty.</span>
              </h1>

              <p className="max-w-xl text-lg font-medium leading-relaxed text-body">
                Deposit USDT, tap <strong className="text-heading">Invest</strong>, and watch your{" "}
                <span className="rounded-md bg-yellow-200 px-1.5 font-bold text-[#0a0a14]">ROI Wallet</span>{" "}
                fill up Monday to Friday. Invite friends and earn on{" "}
                <span className="rounded-md bg-violet-200 px-1.5 font-bold text-[#0a0a14]">7 levels</span>.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <Link href="/register" className="meme-btn meme-btn-yellow text-base">
                  <Rocket className="h-5 w-5" /> Start Earning Free
                </Link>
                <Link href="/products" className="meme-btn meme-btn-white text-base">
                  See Plans <ArrowRight className="h-5 w-5" />
                </Link>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                {[
                  ["⚡", "Instant", "Plan activation"],
                  ["🗓️", "Mon–Fri", "Payout days"],
                  ["🤝", "7 Levels", "Team rewards"],
                ].map(([emoji, big, small]) => (
                  <div key={big} className="flex items-center gap-2.5">
                    <span className="text-3xl">{emoji}</span>
                    <div>
                      <p className="font-display text-xl font-extrabold text-heading">{big}</p>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{small}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bouncing mascot logo */}
            <div className="relative flex justify-center lg:col-span-5">
              <div className="absolute inset-0 m-auto h-72 w-72 rounded-full bg-gradient-to-tr from-yellow-300 via-pink-300 to-violet-400 opacity-70 blur-3xl dark:opacity-40" />
              <div className="meme-spin-slow absolute inset-0 m-auto h-80 w-80 rounded-full border-4 border-dashed border-[#0a0a14]/20 dark:border-yellow-300/30" />
              <span className="meme-bounce absolute left-2 top-6 text-5xl" style={{ animationDelay: "0.3s" }}>🪙</span>
              <span className="meme-bounce absolute right-4 top-1/3 text-4xl" style={{ animationDelay: "1.1s" }}>🚀</span>
              <span className="meme-bounce absolute bottom-6 left-10 text-4xl" style={{ animationDelay: "0.7s" }}>💰</span>
              <span className="meme-bounce absolute bottom-2 right-12 text-5xl" style={{ animationDelay: "1.6s" }}>💎</span>
              <div className="meme-bounce relative">
                <div className="meme-card rounded-[2.5rem] p-8">
                  <RoyaltyLogo priority className="h-52 w-auto sm:h-60" />
                </div>
                <span className="meme-sticker meme-wiggle absolute -top-4 -right-4 bg-yellow-300 text-[#0a0a14]">
                  💎 ROI WALLET
                </span>
                <span className="meme-sticker meme-wiggle absolute -bottom-4 -left-4 bg-violet-400 text-white" style={{ animationDelay: "0.6s" }}>
                  🎁 7-LEVEL BONUS
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ TICKER ============ */}
      <div className="overflow-hidden border-b-2 border-[#0a0a14] bg-yellow-300 py-3.5 text-[#0a0a14] dark:border-amber-400/60">
        <div className="meme-marquee-track font-display text-lg font-extrabold">
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-12 pr-12">
              {TICKER.map((t) => <span key={t + i}>{t}</span>)}
            </div>
          ))}
        </div>
      </div>

      {/* ============ WHY ============ */}
      <section className="bg-canvas py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-3 text-center">
            <span className="meme-sticker bg-pink-300 text-[#0a0a14]"><Sparkles className="h-3.5 w-3.5" /> WHY ROYALTY 7</span>
            <h2 className="font-display text-4xl font-extrabold text-heading sm:text-5xl">
              Simple. Fast. <span className="meme-gradient-text">Actually Fun.</span>
            </h2>
            <p className="text-base text-body">No boring dashboards. No confusing words. Just clear money moves.</p>
          </div>

          <div className="mt-14 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { emoji: "💎", title: "2 Wallets", desc: "ROI Wallet for returns, Referral Wallet for team bonuses. Never mixed up.", bg: "bg-yellow-200" },
              { emoji: "⚡", title: "1-Click Invest", desc: "Got USDT? Tap Invest and your plan starts right now. Zero waiting.", bg: "bg-violet-200" },
              { emoji: "🗓️", title: "Mon–Fri Pay", desc: "Returns credit every weekday. Weekends off. Easy to track.", bg: "bg-emerald-200" },
              { emoji: "👀", title: "See Everything", desc: "Every deposit, payout and withdrawal shows up live in your history.", bg: "bg-pink-200" },
            ].map((f, idx) => (
              <div key={f.title} className="meme-card p-6" style={{ transform: `rotate(${idx % 2 === 0 ? -1.2 : 1.2}deg)` }}>
                <div className={`mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#0a0a14] text-3xl ${f.bg}`}>
                  {f.emoji}
                </div>
                <h3 className="font-display text-2xl font-extrabold text-heading">{f.title}</h3>
                <p className="mt-2 text-sm font-medium leading-relaxed text-body">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PLANS ============ */}
      <section className="meme-hero border-y-2 border-[#0a0a14] py-20 dark:border-amber-400/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <span className="meme-sticker bg-emerald-300 text-[#0a0a14]">🔥 HOT PLANS</span>
              <h2 className="font-display text-4xl font-extrabold text-heading sm:text-5xl">Pick a Plan. Hit Invest.</h2>
            </div>
            <Link href="/products" className="meme-btn meme-btn-white">All Plans <ArrowRight className="h-4 w-4" /></Link>
          </div>

          <div className="mt-12">
            {approvedProducts.length === 0 ? (
              <div className="meme-card flex flex-col items-start justify-between gap-6 bg-yellow-200 p-8 sm:flex-row sm:items-center dark:bg-[#141526]">
                <div>
                  <p className="font-display text-3xl font-extrabold text-[#0a0a14] dark:text-white">🚀 New plans dropping soon!</p>
                  <p className="mt-2 font-medium text-[#0a0a14]/80 dark:text-slate-300">Create your account now so you&apos;re first in line.</p>
                </div>
                <Link href="/register" className="meme-btn meme-btn-purple">Get Early Access <ArrowRight className="h-4 w-4" /></Link>
              </div>
            ) : (
              <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((p, idx) => {
                  const heads = ["bg-yellow-300", "bg-violet-400", "bg-emerald-300", "bg-pink-300"];
                  return (
                    <div key={p.id} className="meme-card flex flex-col overflow-hidden">
                      <div className={`border-b-2 border-[#0a0a14] p-6 text-[#0a0a14] ${heads[idx % heads.length]}`}>
                        <div className="flex items-center justify-between">
                          <span className="rounded-full border-2 border-[#0a0a14] bg-white px-3 py-0.5 text-xs font-extrabold">OPEN NOW</span>
                          <span className="text-2xl">🔥</span>
                        </div>
                        <h3 className="font-display mt-3 text-2xl font-extrabold">{p.name}</h3>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-5 p-6">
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
                        <Link href="/dashboard/investments" className="meme-btn meme-btn-yellow justify-center">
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

      {/* ============ HOW (ROADMAP STYLE) ============ */}
      <section className="bg-canvas py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="space-y-2 text-center">
            <span className="meme-sticker bg-violet-300 text-[#0a0a14]">🗺️ ROADMAP TO PROFIT</span>
            <h2 className="font-display text-4xl font-extrabold text-heading sm:text-5xl">4 Steps. That&apos;s It.</h2>
          </div>
          <div className="mt-14 grid gap-7 md:grid-cols-2 lg:grid-cols-4">
            {[
              ["01", "Sign Up", "Free account in 60 seconds. Get your ID + referral link.", "bg-yellow-300"],
              ["02", "Deposit USDT", "Scan the QR on BEP20 or TRC20. Balance updates itself.", "bg-emerald-300"],
              ["03", "Hit Invest", "Pick a plan, enter amount, done. It starts instantly.", "bg-pink-300"],
              ["04", "Collect & Withdraw", "Mon–Fri returns hit your ROI Wallet. Cash out anytime.", "bg-violet-400"],
            ].map(([n, t, d, bg]) => (
              <div key={n} className="meme-card p-6">
                <span className={`inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#0a0a14] font-display text-2xl font-extrabold text-[#0a0a14] ${bg}`}>{n}</span>
                <h3 className="font-display mt-4 text-xl font-extrabold text-heading">{t}</h3>
                <p className="mt-2 text-sm font-medium text-body">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ REFERRAL ============ */}
      <section className="border-y-2 border-[#0a0a14] bg-violet-600 py-20 text-white dark:border-amber-400/60">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="space-y-5">
            <span className="meme-sticker bg-yellow-300 text-[#0a0a14]">🤝 REFER &amp; EARN</span>
            <h2 className="font-display text-4xl font-extrabold sm:text-5xl">Bring Friends.<br />Earn on 7 Levels. 🎉</h2>
            <p className="text-lg font-medium text-violet-100">
              Share your link. Every time your team grows, bonuses drop straight into your Referral Wallet.
            </p>
            <Link href="/referral-programme" className="meme-btn meme-btn-yellow">How Referrals Work <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
            {(activeReferralLevels.length > 0
              ? activeReferralLevels.map((l) => ({ level: l.level, pct: `${Number(l.approved_percentage)}%` }))
              : Array.from({ length: 7 }, (_, i) => ({ level: i + 1, pct: "★" }))
            ).map((l) => (
              <div key={l.level} className="rounded-2xl border-2 border-[#0a0a14] bg-white p-3 text-center text-[#0a0a14] shadow-[4px_4px_0_0_#0a0a14]">
                <p className="text-xs font-extrabold uppercase">L{l.level}</p>
                <p className="font-display text-xl font-extrabold">{l.pct}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FAQ ============ */}
      <section className="bg-canvas py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-center font-display text-4xl font-extrabold text-heading sm:text-5xl">Got Questions? 🤔</h2>
          <div className="mt-10 space-y-4">
            {FAQS.map((f, i) => (
              <details key={f.q} open={i === 0} className="meme-card group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg font-extrabold text-heading">
                  {f.q}
                  <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm font-medium leading-relaxed text-body">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FINAL CTA ============ */}
      <section className="bg-canvas pb-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="meme-card relative overflow-hidden bg-yellow-300 p-10 text-center text-[#0a0a14] sm:p-14 dark:bg-yellow-300">
            <Image src="/royalty7-mark.png" alt="" width={120} height={120} className="meme-bounce mx-auto h-24 w-24 object-contain" />
            <h2 className="font-display mt-4 text-4xl font-extrabold sm:text-5xl">Ready to Join the Royalty? 👑</h2>
            <p className="mx-auto mt-3 max-w-xl text-lg font-semibold">Free account. Instant plans. Weekday payouts. Let&apos;s go.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-4">
              <Link href="/register" className="meme-btn meme-btn-purple text-base"><Rocket className="h-5 w-5" /> Create Free Account</Link>
              <Link href="/login" className="meme-btn meme-btn-white text-base">Sign In</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
