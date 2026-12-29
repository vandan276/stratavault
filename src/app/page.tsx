import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  FolderTree,
  Globe2,
  History,
  Layers,
  LayoutDashboard,
  Lock,
  QrCode,
  ShieldCheck,
  TrendingUp,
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
  { value: "10", unit: "USDT", label: "Minimum investment & withdrawal" },
  { value: "Mon–Fri", unit: "", label: "Automated 12:00 AM IST credits" },
  { value: "7", unit: "levels", label: "Segregated referral ledger" },
  { value: "15", unit: "blocks", label: "BEP-20 on-chain confirmations" },
];

const MARKETS = [
  "USDT · BEP-20",
  "BTC",
  "ETH",
  "BNB",
  "SOL",
  "XRP",
  "GOLD",
  "SILVER",
  "CRUDE OIL",
  "NATURAL GAS",
  "BSC MAINNET",
];

const PREVIEW_NAV = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Wallets", icon: Wallet },
  { label: "Deposit", icon: ArrowDownToLine },
  { label: "Withdraw", icon: ArrowUpFromLine },
  { label: "Plans", icon: TrendingUp },
  { label: "Team", icon: FolderTree },
  { label: "Ledger", icon: History },
];

const PREVIEW_BARS = [38, 52, 46, 64, 58, 0, 0, 44, 61, 55, 72, 68, 0, 0, 57, 74, 66, 81, 77];

const PREVIEW_ACTIVITY: Array<[string, string, string, boolean]> = [
  ["ROI distribution", "12:00 AM IST", "+$175.00", true],
  ["Level-1 referral", "Referral Wallet", "+$45.00", true],
  ["BEP-20 payout", "Confirmed", "-$450.00", false],
];

const ICON_TILE =
  "flex h-11 w-11 items-center justify-center rounded-xl bg-royal-soft text-royal dark:bg-gold/10 dark:text-gold";

function SectionHeading({
  eyebrow,
  title,
  accent,
  copy,
  align = "center",
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  copy?: string;
  align?: "center" | "left";
}) {
  return (
    <div
      className={
        align === "center" ? "mx-auto max-w-3xl space-y-4 text-center" : "max-w-xl space-y-4"
      }
    >
      <span className="lux-eyebrow">{eyebrow}</span>
      <h2 className="lux-reveal font-display text-[2.15rem] font-semibold leading-[1.05] tracking-[-0.045em] text-heading sm:text-5xl lg:text-[3.5rem]">
        {title} {accent && <span className="corp-accent-text">{accent}</span>}
      </h2>
      {copy && <p className="text-base leading-relaxed text-body sm:text-lg">{copy}</p>}
    </div>
  );
}

export default async function HomePage() {
  const { approvedProducts, networks, activeReferralLevels } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* ============ 1. HERO ============ */}
      <section className="corp-hero-canvas -mt-[76px] overflow-x-clip">
        <div className="lux-aurora" aria-hidden="true">
          <span className="left-[8%] top-[-12%] h-[460px] w-[460px] bg-royal/50" />
          <span
            className="right-[4%] top-[6%] h-[380px] w-[380px] bg-gold/40"
            style={{ animationDelay: "-7s" }}
          />
        </div>
        <div className="corp-grid-bg">
          <div className="mx-auto max-w-7xl px-4 pt-32 sm:px-6 sm:pt-40 lg:px-8 lg:pt-44">
            <div className="mx-auto max-w-4xl text-center">
              <div className="lux-rise inline-flex items-center gap-2.5 rounded-full border border-hairline bg-surface/70 py-1 pr-4 pl-1 text-xs font-medium text-body shadow-[inset_0_1px_0_var(--sv-card-highlight)] backdrop-blur-md">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-gold-light dark:bg-gold dark:text-on-gold">
                  <span className="lux-live h-1.5 w-1.5 rounded-full bg-gold dark:bg-on-gold" />
                  Live
                </span>
                USDT settlement on BNB Smart Chain
              </div>

              <h1
                className="lux-rise mt-8 font-display text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.05em] sm:text-7xl lg:text-[5.75rem]"
                style={{ animationDelay: "80ms" }}
              >
                <span className="lux-headline">Structured USDT capital,</span>
                <br className="hidden sm:block" />{" "}
                <span className="corp-accent-text text-[1.08em]">engineered for clarity.</span>
              </h1>

              <p
                className="lux-rise mx-auto mt-7 max-w-2xl text-base leading-relaxed text-body sm:text-xl"
                style={{ animationDelay: "160ms" }}
              >
                Deposit USDT via BEP-20, activate structured plans in seconds, and follow automated
                Monday–Friday distributions in a segregated ROI Wallet — with 7-level network
                commissions kept in a separate Referral Wallet.
              </p>

              <div
                className="lux-rise mt-10 flex flex-col justify-center gap-3 sm:flex-row sm:items-center"
                style={{ animationDelay: "240ms" }}
              >
                <Button size="lg" className="h-13 w-full px-8 sm:w-auto" asChild>
                  <Link href="/register">
                    Open client account <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="h-13 w-full px-8 sm:w-auto" asChild>
                  <Link href="/products">
                    Explore plans <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>

              <ul
                className="lux-rise mt-8 flex flex-wrap justify-center gap-x-7 gap-y-2.5 text-sm text-muted"
                style={{ animationDelay: "320ms" }}
              >
                {["Start from 10 USDT", "Crypto & commodities desk", "Mon–Fri automated credits"].map(
                  (item) => (
                    <li key={item} className="inline-flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
                      {item}
                    </li>
                  )
                )}
              </ul>
            </div>

            {/* ---- Product shot: illustrative client portal ---- */}
            <div
              className="lux-rise relative mx-auto mt-16 max-w-6xl sm:mt-20"
              style={{ animationDelay: "420ms" }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 -top-10 h-64 rounded-full bg-[radial-gradient(closest-side,rgba(47,76,240,0.45),transparent)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(84,112,255,0.4),transparent)]"
              />
              <div className="lux-tilt">
                <div className="lux-glow-border relative rounded-[1.75rem] border border-white/10 bg-navy-950/80 p-2 shadow-[0_60px_140px_-40px_rgba(4,6,15,0.85)] backdrop-blur-xl sm:p-2.5">
                  <div className="overflow-hidden rounded-[1.35rem] border border-white/[0.06] bg-[#070a17]">
                    {/* window chrome */}
                    <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
                      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                      <div className="mx-auto hidden items-center gap-2 rounded-md bg-white/[0.04] px-3 py-1 font-mono-tabular text-[11px] text-slate sm:flex">
                        <Lock className="h-3 w-3" /> royalty7 · client portal
                      </div>
                      <span className="ml-auto rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate sm:ml-0">
                        Illustrative UI
                      </span>
                    </div>

                    <div className="grid grid-cols-12">
                      {/* sidebar */}
                      <aside className="col-span-3 hidden border-r border-white/[0.06] p-4 lg:block">
                        <div className="flex items-center gap-2.5 px-1">
                          <Image
                            src="/royalty7-mark.png"
                            alt=""
                            width={28}
                            height={28}
                            className="h-7 w-7 object-contain"
                          />
                          <span className="text-sm font-semibold text-snow">Royalty 7</span>
                        </div>
                        <div className="mt-6 space-y-1">
                          {PREVIEW_NAV.map((n) => (
                            <div
                              key={n.label}
                              className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs ${
                                n.active ? "bg-white/[0.07] font-medium text-snow" : "text-slate"
                              }`}
                            >
                              <n.icon className={`h-3.5 w-3.5 ${n.active ? "text-gold" : ""}`} />
                              {n.label}
                            </div>
                          ))}
                        </div>
                      </aside>

                      {/* main */}
                      <div className="col-span-12 space-y-4 p-4 sm:p-6 lg:col-span-9">
                        <div className="flex items-center justify-between">
                          <div className="text-left">
                            <p className="text-[11px] text-slate">Welcome back</p>
                            <p className="text-base font-semibold text-snow sm:text-lg">
                              Portfolio overview
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="hidden items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 font-mono-tabular text-[10px] text-slate sm:inline-flex">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> BEP-20
                              live
                            </span>
                            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-slate">
                              <Bell className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>

                        <div className="grid gap-3 text-left sm:grid-cols-3">
                          <div className="paynx-lime-card rounded-2xl p-4">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-on-gold/70">
                                Total portfolio
                              </span>
                              <Image
                                src="/royalty7-mark.png"
                                alt=""
                                width={22}
                                height={22}
                                className="h-5 w-5 object-contain"
                              />
                            </div>
                            <p className="mt-3 font-mono-tabular text-2xl font-semibold tracking-tight text-on-gold">
                              $23,590<span className="text-base opacity-60">.73</span>
                            </p>
                            <p className="mt-6 font-mono-tabular text-[10px] tracking-[0.2em] text-on-gold/60">
                              R7 •••• 0007
                            </p>
                          </div>
                          {[
                            { label: "ROI Wallet", value: "$4,820.00", sub: "Mon–Fri credits" },
                            { label: "Referral Wallet", value: "$1,640.73", sub: "7-level rewards" },
                          ].map((w) => (
                            <div
                              key={w.label}
                              className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4"
                            >
                              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate">
                                {w.label}
                              </p>
                              <p className="mt-3 font-mono-tabular text-xl font-semibold text-snow">
                                {w.value}
                              </p>
                              <p className="mt-1 text-[11px] text-gold">{w.sub}</p>
                            </div>
                          ))}
                        </div>

                        <div className="hidden gap-3 text-left sm:grid sm:grid-cols-5">
                          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:col-span-3">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-medium text-snow">Weekday distributions</p>
                              <span className="font-mono-tabular text-[10px] text-slate">
                                Sat/Sun · no accrual
                              </span>
                            </div>
                            <div className="mt-4 flex h-28 items-end gap-1.5">
                              {PREVIEW_BARS.map((h, i) => {
                                const last = i === PREVIEW_BARS.length - 1;
                                return (
                                  <div
                                    key={i}
                                    className={`lux-grow flex-1 rounded-t-[3px] ${
                                      h === 0
                                        ? "h-1 bg-white/[0.06]"
                                        : last
                                          ? "bg-gradient-to-t from-gold-deep to-gold-light"
                                          : "bg-gradient-to-t from-royal-deep to-royal-bright"
                                    }`}
                                    style={{
                                      height: h === 0 ? undefined : `${h}%`,
                                      animationDelay: `${600 + i * 40}ms`,
                                    }}
                                  />
                                );
                              })}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:col-span-2">
                            <p className="text-xs font-medium text-snow">Recent activity</p>
                            <div className="mt-3 space-y-3">
                              {PREVIEW_ACTIVITY.map(([t, m, a, pos]) => (
                                <div key={t} className="flex items-center gap-2.5">
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                      pos ? "bg-gold/15 text-gold" : "bg-white/[0.06] text-slate"
                                    }`}
                                  >
                                    {pos ? (
                                      <ArrowDownToLine className="h-3.5 w-3.5" />
                                    ) : (
                                      <ArrowUpFromLine className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-[11px] font-medium text-snow">{t}</p>
                                    <p className="truncate text-[10px] text-slate">{m}</p>
                                  </div>
                                  <span
                                    className={`font-mono-tabular text-[11px] font-semibold ${
                                      pos ? "text-gold" : "text-slate"
                                    }`}
                                  >
                                    {a}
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
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -bottom-px h-40 bg-gradient-to-t from-canvas to-transparent"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ============ 2. MARKETS MARQUEE ============ */}
      <section className="border-y border-hairline py-7">
        <p className="mb-5 text-center font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-muted">
          Capital deployed across liquid global markets
        </p>
        <div className="lux-marquee overflow-hidden">
          <div className="lux-marquee-track">
            {[0, 1].map((dup) => (
              <div
                key={dup}
                className="flex shrink-0 items-center gap-14 pr-14"
                aria-hidden={dup === 1}
              >
                {MARKETS.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-3 whitespace-nowrap font-display text-lg font-semibold tracking-tight text-heading/55"
                  >
                    <span className="h-1.5 w-1.5 rotate-45 bg-gold" />
                    {t}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ 3. KEY METRICS ============ */}
      <section className="bg-canvas">
        <div className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 lg:grid-cols-4 lg:px-8">
          {KEY_METRICS.map((m, i) => (
            <div
              key={m.label}
              className={`lux-reveal border-hairline px-3 py-10 sm:px-6 sm:py-14 ${
                i % 2 === 1 ? "border-l" : ""
              } ${i >= 2 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}
            >
              <p className="font-display text-4xl font-semibold tracking-[-0.05em] text-heading sm:text-6xl">
                {m.value}
                {m.unit && (
                  <span className="ml-1.5 font-serif-display text-2xl italic text-accent sm:text-3xl">
                    {m.unit}
                  </span>
                )}
              </p>
              <p className="mt-3 text-sm text-muted">{m.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ============ 4. HOW IT WORKS ============ */}
      <section className="corp-section-tint border-y border-hairline py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="How it works"
            title="From deposit to distribution"
            accent="in three steps."
          />

          <div className="relative mt-16 grid gap-12 lg:grid-cols-3 lg:gap-6">
            <div
              aria-hidden="true"
              className="absolute top-7 right-[16%] left-[16%] hidden h-px bg-gradient-to-r from-royal/0 via-royal/40 to-gold/0 lg:block dark:via-gold/40"
            />
            {[
              {
                icon: QrCode,
                title: "Deposit USDT via BEP-20",
                desc: "Generate a dedicated BNB Smart Chain address with a live QR code. Confirmed transfers credit your Main Wallet automatically.",
              },
              {
                icon: Zap,
                title: "Activate a plan instantly",
                desc: "Choose an open plan, review its disclosure terms, and deploy capital immediately with self-service activation.",
              },
              {
                icon: CalendarClock,
                title: "Receive weekday credits",
                desc: "Net distributions settle Monday–Friday at 12:00 AM IST into your ROI Wallet, ready to withdraw from 10 USDT.",
              },
            ].map((s, i) => (
              <div key={s.title} className="lux-reveal relative text-center">
                <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-hairline bg-surface shadow-[var(--sv-card-shadow)]">
                  <s.icon className="h-6 w-6 text-accent" />
                  <span className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink font-mono-tabular text-[10px] font-semibold text-gold-light dark:bg-gold dark:text-on-gold">
                    {i + 1}
                  </span>
                </div>
                <h3 className="mt-6 font-display text-xl font-semibold text-heading">{s.title}</h3>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-body">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ 5. PLATFORM BENTO ============ */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Platform"
            title="Institutional controls,"
            accent="effortless visibility."
            copy="Every deposit, activation, credit and payout is recorded in a double-entry ledger — with your profits and network rewards kept in separate wallets."
          />

          <div className="mt-16 grid gap-5 md:grid-cols-6">
            {/* Dual wallet */}
            <div className="lux-reveal fintech-card fintech-card-hover overflow-hidden rounded-[1.75rem] p-7 sm:p-9 md:col-span-4">
              <div className="grid items-center gap-8 sm:grid-cols-2">
                <div>
                  <span className="lux-eyebrow">Segregated accounting</span>
                  <h3 className="mt-4 font-display text-2xl font-semibold text-heading sm:text-3xl">
                    ROI Wallet &amp; Referral Wallet
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-body">
                    Distributions and commissions never mix. Request BEP-20 withdrawals from either
                    wallet with full transaction auditability.
                  </p>
                </div>
                <div className="relative h-60 sm:h-64">
                  <div className="paynx-obsidian-card absolute top-0 right-8 left-0 rotate-[-6deg] rounded-2xl p-5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate">
                      Referral Wallet
                    </p>
                    <p className="mt-3 font-mono-tabular text-xl font-semibold text-snow">
                      7 tiers
                    </p>
                    <p className="mt-6 font-mono-tabular text-[10px] tracking-[0.2em] text-slate">
                      R7 •••• 0002
                    </p>
                  </div>
                  <div className="paynx-lime-card absolute top-16 right-0 left-8 rotate-[3deg] rounded-2xl p-5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-on-gold/70">
                      ROI Wallet
                    </p>
                    <p className="mt-3 font-mono-tabular text-xl font-semibold text-on-gold">
                      Mon–Fri
                    </p>
                    <p className="mt-6 font-mono-tabular text-[10px] tracking-[0.2em] text-on-gold/60">
                      R7 •••• 0001
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 7-level */}
            <div className="lux-reveal paynx-obsidian-card flex flex-col justify-between rounded-[1.75rem] p-7 sm:p-9 md:col-span-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
                  7-level hierarchy
                </span>
                <h3 className="mt-3 font-display text-2xl font-semibold text-snow">
                  Structured network growth
                </h3>
              </div>
              <div className="mt-8 flex h-36 items-end gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((lvl) => {
                  const found = activeReferralLevels.find((a) => a.level === lvl);
                  return (
                    <div key={lvl} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                      <span className="font-mono-tabular text-[10px] font-semibold text-gold-light">
                        {found ? `${Number(found.approved_percentage)}%` : ""}
                      </span>
                      <div
                        className="lux-grow w-full rounded-t-md bg-gradient-to-t from-royal-deep via-royal to-gold"
                        style={{
                          height: `${88 - (lvl - 1) * 11}%`,
                          animationDelay: `${lvl * 80}ms`,
                        }}
                      />
                      <span className="font-mono-tabular text-[10px] text-slate">L{lvl}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Markets */}
            <div className="lux-reveal fintech-card fintech-card-hover rounded-[1.75rem] p-7 md:col-span-3">
              <div className="flex items-center gap-3">
                <span className={ICON_TILE}>
                  <CandlestickChart className="h-5 w-5" />
                </span>
                <span className={ICON_TILE}>
                  <Globe2 className="h-5 w-5" />
                </span>
              </div>
              <h3 className="mt-5 font-display text-xl font-semibold text-heading">
                Digital assets &amp; international commodities
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Desk strategies across high-volume digital assets, balanced with precious metals and
                energy benchmarks for macro-linked liquidity.
              </p>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {["BTC", "ETH", "BNB", "SOL", "XRP", "GOLD", "SILVER", "CRUDE", "NAT GAS"].map(
                  (t) => (
                    <span
                      key={t}
                      className="rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-heading"
                    >
                      {t}
                    </span>
                  )
                )}
              </div>
            </div>

            {/* Gateway */}
            <div className="lux-reveal fintech-card fintech-card-hover min-w-0 rounded-[1.75rem] p-7 md:col-span-3">
              <span className={ICON_TILE}>
                <QrCode className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold text-heading">
                Automated BEP-20 payment gateway
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Unique deposit sessions with scannable QR codes, real-time confirmation tracking,
                and direct BscScan verification.
              </p>
              <div className="mt-5 min-w-0">
                <NetworkBar
                  bep20Contract={
                    networks?.BEP20.contract ?? "0x55d398326f99059fF775485246999027B3197955"
                  }
                  bep20Confirmations={networks?.BEP20.requiredConfirmations ?? 15}
                />
              </div>
            </div>

            {/* Ledger */}
            <div className="lux-reveal fintech-card fintech-card-hover rounded-[1.75rem] p-7 md:col-span-2">
              <span className={ICON_TILE}>
                <Layers className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-lg font-semibold text-heading">
                Immutable double-entry ledger
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Every movement is recorded permanently with auditable reference IDs.
              </p>
            </div>

            {/* Allowlist */}
            <div className="lux-reveal fintech-card fintech-card-hover rounded-[1.75rem] p-7 md:col-span-2">
              <span className={ICON_TILE}>
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-lg font-semibold text-heading">
                Allowlisted withdrawals
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Payouts route only to verified BEP-20 addresses with cooling-off safeguards.
              </p>
            </div>

            {/* Schedule */}
            <div className="lux-reveal fintech-card fintech-card-hover rounded-[1.75rem] p-7 md:col-span-2">
              <span className={ICON_TILE}>
                <CalendarClock className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-lg font-semibold text-heading">
                Weekday settlement calendar
              </h3>
              <div className="mt-4 grid grid-cols-7 gap-1">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                  <span
                    key={i}
                    className={`flex h-8 items-center justify-center rounded-md font-mono-tabular text-[11px] font-semibold ${
                      i < 5
                        ? "bg-ink text-gold-light dark:bg-gold dark:text-on-gold"
                        : "bg-subtle text-muted"
                    }`}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 6. EXPLAINER VIDEO & PLAN PDF ============ */}
      <ExplainerMediaSection />

      {/* ============ 7. CALCULATOR ============ */}
      <section id="calculator" className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto grid max-w-7xl items-start gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:sticky lg:top-28 lg:col-span-5">
            <SectionHeading
              align="left"
              eyebrow="Capital modeling"
              title="Model your allocation"
              accent="before you commit."
              copy="Estimate illustrative weekday payouts and Level-1 referral commissions, then see exactly how capital flows into your segregated wallets."
            />
            <ul className="mt-8 space-y-3 text-sm text-body">
              {[
                "Illustrative projections only — never a guarantee",
                "Saturday & Sunday accrue no distributions",
                "Withdraw from 10 USDT in round-step denominations",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <ProfitCalculator activeLevels={activeReferralLevels} />
          </div>
        </div>
      </section>

      {/* ============ 8. OPERATING TERMS (always-dark band) ============ */}
      <section className="relative overflow-hidden bg-navy-950 py-24 text-snow sm:py-32">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_400px_at_15%_0%,rgba(47,76,240,0.28),transparent_70%),radial-gradient(700px_400px_at_100%_100%,rgba(227,185,85,0.12),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-4">
            <span className="lux-eyebrow !text-gold">Governance &amp; rules</span>
            <h2 className="font-display text-[2.15rem] font-semibold leading-[1.05] tracking-[-0.045em] sm:text-5xl">
              Key operating terms,{" "}
              <span className="font-serif-display italic text-gold">stated plainly.</span>
            </h2>
          </div>

          <div className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 lg:grid-cols-4">
            {[
              { icon: Wallet, label: "Minimum investment", val: "10 USDT" },
              { icon: ArrowUpFromLine, label: "Minimum withdrawal", val: "10 USDT" },
              { icon: Layers, label: "Withdrawal steps", val: "Round tens" },
              { icon: CalendarClock, label: "Daily ROI settlement", val: "12:00 AM IST" },
            ].map((item) => (
              <div key={item.label} className="bg-navy-950 p-6 sm:p-8">
                <item.icon className="h-5 w-5 text-gold" />
                <p className="mt-6 text-xs uppercase tracking-[0.14em] text-slate">{item.label}</p>
                <p className="mt-1.5 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-col gap-4 rounded-3xl border border-gold/25 bg-gold/[0.06] p-6 sm:flex-row sm:items-center sm:gap-5 sm:p-7">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gold text-on-gold">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-lg font-semibold">
                Principal commitment policy — deposits are non-refundable
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate">
                Deposited capital is committed to active trading operations and cannot be withdrawn
                as principal. Only profits credited to your ROI Wallet and approved commissions in
                your Referral Wallet are eligible for withdrawal.
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
              <h3 className="font-display text-lg font-semibold">
                Permitted withdrawal denominations
              </h3>
              <p className="mt-1 text-sm text-slate">
                Withdrawals execute exclusively in standardized round-step increments:
              </p>
              <div className="mt-5 space-y-2 font-mono-tabular text-xs">
                {[
                  [10, 20, 30, 40, 50, 60, 70, 80, 90],
                  [100, 200, 300, 400, 500, 600, 700, 800, 900],
                  [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000],
                ].map((row) => (
                  <div key={row[0]} className="flex flex-wrap gap-1.5">
                    {row.map((v) => (
                      <span
                        key={v}
                        className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-snow"
                      >
                        {v.toLocaleString()}
                      </span>
                    ))}
                  </div>
                ))}
                <p className="pt-1 text-slate">…continuing in 10,000, 20,000 increments.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
              <h3 className="font-display text-lg font-semibold">Automated settlement governance</h3>
              <ul className="mt-5 space-y-4 text-sm text-slate">
                {[
                  [
                    "Automated 12:00 AM IST credits:",
                    "Weekday Mon–Fri ROI distributions settle automatically into your ROI Wallet.",
                  ],
                  [
                    "100% net payout:",
                    "Request any eligible denomination from your ROI or Referral Wallet for direct BEP-20 settlement.",
                  ],
                  [
                    "Allowlisted destination security:",
                    "Withdrawals route exclusively to user-verified BEP-20 addresses protected by cooling-off safeguards.",
                  ],
                ].map(([b, t]) => (
                  <li key={b} className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                    <span>
                      <strong className="font-semibold text-snow">{b}</strong> {t}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-xs text-slate">
                Review complete specifications in our{" "}
                <Link
                  href="/terms"
                  className="font-semibold text-gold underline-offset-4 hover:underline"
                >
                  Terms &amp; Conditions
                </Link>
                .
              </p>
            </div>
          </div>

          <p className="mt-8 text-center text-xs text-slate">
            Market participation entails volatility risk. Distributions depend on trading
            performance and are never guaranteed.
          </p>
        </div>
      </section>

      {/* ============ 9. PLANS ============ */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <SectionHeading
              align="left"
              eyebrow="Structured products"
              title="Active USDT"
              accent="investment plans."
            />
            <Button variant="outline" asChild>
              <Link href="/products">
                View all plans <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-14">
            {approvedProducts.length === 0 ? (
              <div className="lux-reveal fintech-card flex flex-col items-start justify-between gap-6 rounded-[1.75rem] p-8 sm:flex-row sm:items-center sm:p-12">
                <div className="max-w-xl">
                  <span className="corp-pill">Upcoming release</span>
                  <h3 className="mt-4 font-display text-2xl font-semibold text-heading sm:text-3xl">
                    New structured plans opening soon
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-body sm:text-base">
                    Open your client account now so your BEP-20 deposit address, Member ID, and
                    7-level referral link are prepared ahead of the next allocation window.
                  </p>
                </div>
                <Button size="lg" className="w-full shrink-0 sm:w-auto" asChild>
                  <Link href="/register">
                    Register early access <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((p, idx) => {
                  const featured = idx === 0;
                  return (
                    <div
                      key={p.id}
                      className={`lux-reveal flex min-w-0 flex-col rounded-[1.75rem] ${
                        featured
                          ? "paynx-obsidian-card lux-glow-border"
                          : "fintech-card fintech-card-hover"
                      }`}
                    >
                      <div className="p-7">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 font-mono-tabular text-[10px] font-medium uppercase tracking-[0.12em] ${
                              featured
                                ? "bg-gold text-on-gold"
                                : "bg-royal-soft text-royal dark:bg-gold/10 dark:text-gold"
                            }`}
                          >
                            {featured ? "Featured · Open" : "Open · Instant start"}
                          </span>
                          <ShieldCheck
                            className={`h-4 w-4 ${featured ? "text-gold" : "text-accent"}`}
                          />
                        </div>
                        <h3
                          className={`mt-6 font-display text-2xl font-semibold tracking-tight ${
                            featured ? "text-snow" : "text-heading"
                          }`}
                        >
                          {p.name}
                        </h3>
                        <p
                          className={`mt-1 font-mono-tabular text-sm ${
                            featured ? "text-slate" : "text-muted"
                          }`}
                        >
                          {formatUsdt(p.minimum_investment)} – {formatUsdt(p.maximum_investment)}{" "}
                          USDT
                        </p>
                      </div>
                      <div
                        className={`mt-auto space-y-5 border-t p-7 ${
                          featured ? "border-white/10" : "border-hairline"
                        }`}
                      >
                        <dl className="grid grid-cols-2 gap-4 text-sm">
                          {[
                            ["Duration", `${p.duration_days} days`],
                            ["Schedule", "Mon–Fri"],
                          ].map(([k, v]) => (
                            <div key={k}>
                              <dt
                                className={`text-[11px] uppercase tracking-[0.14em] ${
                                  featured ? "text-slate" : "text-muted"
                                }`}
                              >
                                {k}
                              </dt>
                              <dd
                                className={`mt-1 font-mono-tabular font-semibold ${
                                  featured ? "text-snow" : "text-heading"
                                }`}
                              >
                                {v}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        <Button
                          size="lg"
                          variant={featured ? "gold" : "default"}
                          className="w-full"
                          asChild
                        >
                          <Link href="/dashboard/investments">
                            Allocate in portal <ArrowRight className="h-4 w-4" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============ 10. FAQ ============ */}
      <section className="corp-section-tint border-t border-hairline py-24 sm:py-32">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-4">
            <SectionHeading
              align="left"
              eyebrow="Questions"
              title="Everything you"
              accent="need to know."
            />
            <p className="mt-5 text-sm text-body">
              Still unsure?{" "}
              <Link href="/contact" className="font-semibold text-accent hover:underline">
                Contact client support
              </Link>
              .
            </p>
          </div>
          <div className="divide-y divide-hairline border-y border-hairline lg:col-span-8">
            {FAQS.map((f, i) => (
              <details key={f.q} open={i === 0} className="group py-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-lg font-medium text-heading">
                  {f.q}
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline transition-colors group-open:border-transparent group-open:bg-ink group-open:text-gold-light dark:group-open:bg-gold dark:group-open:text-on-gold">
                    <ChevronDown className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
                  </span>
                </summary>
                <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-body">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ============ 11. CTA ============ */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="lux-reveal lux-glow-border relative overflow-hidden rounded-[2.5rem] bg-navy-950 px-6 py-16 text-center shadow-[0_50px_120px_-40px_rgba(4,6,15,0.7)] sm:px-14 sm:py-24">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -bottom-1/2 mx-auto h-[140%] max-w-4xl rounded-full bg-[radial-gradient(closest-side,rgba(47,76,240,0.45),transparent)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_100%,#000,transparent)]"
            />
            <div className="relative mx-auto max-w-2xl">
              <Image
                src="/royalty7-mark.png"
                alt="Royalty 7"
                width={88}
                height={88}
                className="mx-auto h-20 w-20 object-contain drop-shadow-[0_10px_30px_rgba(227,185,85,0.35)]"
              />
              <h2 className="mt-6 font-display text-4xl font-semibold tracking-[-0.045em] text-snow sm:text-6xl sm:leading-[1.02]">
                Begin managing your USDT portfolio{" "}
                <span className="font-serif-display italic text-gold">today.</span>
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-slate sm:text-lg">
                Open your client account in under a minute to access automated BEP-20 deposits,
                weekday ROI settlements, and 7-level referral tracking.
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row sm:items-center">
                <Button size="lg" variant="gold" className="h-13 px-8" asChild>
                  <Link href="/register">
                    Open free client account <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Link
                  href="/login"
                  className="inline-flex h-13 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-8 text-sm font-semibold text-snow backdrop-blur-md transition-all hover:bg-white/[0.08] sm:text-base"
                >
                  Client sign in
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky mobile CTA */}
      <div className="h-20 sm:hidden" aria-hidden="true" />
      <div className="lux-glass fixed inset-x-0 bottom-0 z-40 border-t border-hairline px-4 py-3 sm:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold text-heading">Start from 10 USDT</p>
            <p className="text-[11px] text-muted">Mon–Fri credits · 7-level ledger</p>
          </div>
          <Button size="sm" asChild>
            <Link href="/register">
              Open account <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </PublicShell>
  );
}
