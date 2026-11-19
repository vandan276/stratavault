"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarDays, Flame, Rocket, Users } from "lucide-react";

const PRESETS = [100, 500, 1000, 5000, 10000];
const DAYS = [
  { label: "MON", active: true },
  { label: "TUE", active: true },
  { label: "WED", active: true },
  { label: "THU", active: true },
  { label: "FRI", active: true },
  { label: "SAT", active: false },
  { label: "SUN", active: false },
];

export function ProfitCalculator({
  activeLevels,
}: {
  activeLevels: Array<{ level: number; approved_percentage: string }>;
}) {
  const [tab, setTab] = useState<"roi" | "team">("roi");
  const [amount, setAmount] = useState(1000);
  const [ratePct, setRatePct] = useState(7);
  const [friends, setFriends] = useState(10);

  const dailyRoi = amount * (ratePct / 100);
  const weeklyRoi = dailyRoi * 5;
  const total20Weekdays = dailyRoi * 20;

  const l1Pct =
    activeLevels.find((l) => l.level === 1)?.approved_percentage
      ? Number(activeLevels.find((l) => l.level === 1)!.approved_percentage)
      : 5;
  const estTeamBonus = friends * 500 * (l1Pct / 100);

  return (
    <div className="meme-card w-full max-w-full overflow-hidden bg-white dark:bg-[#0c0e1f]">
      {/* Top Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b-2 border-[#0a0a14] bg-yellow-300 px-4 py-3.5 text-[#0a0a14] sm:px-5 sm:py-4 dark:border-amber-400/70">
        <div className="flex items-center gap-2 font-display text-base font-extrabold sm:text-lg">
          <Flame className="h-5 w-5 shrink-0" />
          <span>Interactive Estimator</span>
        </div>
        <div className="inline-flex rounded-full border-2 border-[#0a0a14] bg-white p-0.5 text-[11px] font-extrabold sm:text-xs">
          <button
            type="button"
            onClick={() => setTab("roi")}
            className={`cursor-pointer rounded-full px-2.5 py-1.5 transition-all sm:px-3.5 ${
              tab === "roi"
                ? "bg-violet-600 text-white"
                : "text-[#0a0a14] hover:bg-slate-100"
            }`}
          >
            💎 ROI Wallet
          </button>
          <button
            type="button"
            onClick={() => setTab("team")}
            className={`cursor-pointer rounded-full px-2.5 py-1.5 transition-all sm:px-3.5 ${
              tab === "team"
                ? "bg-violet-600 text-white"
                : "text-[#0a0a14] hover:bg-slate-100"
            }`}
          >
            🤝 7-Level Team
          </button>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:space-y-6 sm:p-7">
        {tab === "roi" ? (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-muted">
                  Pick Your USDT Amount
                </span>
                <span className="font-mono-tabular rounded-xl border-2 border-[#0a0a14] bg-yellow-200 px-3 py-1 text-xl font-extrabold text-[#0a0a14] dark:border-amber-300">
                  {amount.toLocaleString()} USDT
                </span>
              </div>

              <input
                type="range"
                min={100}
                max={25000}
                step={100}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                aria-label="USDT amount"
                className="meme-slider w-full cursor-pointer"
              />

              <div className="flex flex-wrap gap-2">
                {PRESETS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmount(val)}
                    className={`cursor-pointer rounded-full border-2 border-[#0a0a14] px-3 py-1 font-mono-tabular text-xs font-extrabold transition-all dark:border-amber-400/70 ${
                      amount === val
                        ? "bg-violet-600 text-white shadow-[2px_2px_0_0_#0a0a14]"
                        : "bg-subtle text-heading hover:bg-yellow-200 hover:text-[#0a0a14]"
                    }`}
                  >
                    ${val.toLocaleString()}
                  </button>
                ))}
                <select
                  value={ratePct}
                  onChange={(e) => setRatePct(Number(e.target.value))}
                  aria-label="Illustrative daily rate"
                  className="ml-auto cursor-pointer rounded-full border-2 border-[#0a0a14] bg-emerald-200 px-3 py-1 font-mono-tabular text-xs font-extrabold text-[#0a0a14]"
                >
                  <option value={3}>3% Sample</option>
                  <option value={5}>5% Sample</option>
                  <option value={7}>7% Sample</option>
                </select>
              </div>
            </div>

            {/* Live Big Output Tiles */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border-2 border-[#0a0a14] bg-emerald-200 p-4 text-[#0a0a14] shadow-[4px_4px_0_0_#0a0a14]">
                <p className="text-[11px] font-extrabold uppercase tracking-wide opacity-80">
                  Per Weekday
                </p>
                <p className="font-mono-tabular mt-1 text-xl font-extrabold">
                  +{dailyRoi.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] font-bold">USDT / day</p>
              </div>
              <div className="rounded-2xl border-2 border-[#0a0a14] bg-sky-200 p-4 text-[#0a0a14] shadow-[4px_4px_0_0_#0a0a14]">
                <p className="text-[11px] font-extrabold uppercase tracking-wide opacity-80">
                  5 Weekdays
                </p>
                <p className="font-mono-tabular mt-1 text-xl font-extrabold">
                  +{weeklyRoi.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] font-bold">USDT / week</p>
              </div>
              <div className="rounded-2xl border-2 border-[#0a0a14] bg-yellow-300 p-4 text-[#0a0a14] shadow-[4px_4px_0_0_#0a0a14]">
                <p className="text-[11px] font-extrabold uppercase tracking-wide opacity-80">
                  20 Weekdays
                </p>
                <p className="font-mono-tabular mt-1 text-xl font-extrabold">
                  +{total20Weekdays.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] font-bold">USDT total</p>
              </div>
            </div>

            {/* Live Mon-Fri Schedule Strip */}
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted">
                <CalendarDays className="h-3.5 w-3.5 text-violet-600 dark:text-yellow-300" />
                Mon–Fri Active Payout Calendar
              </p>
              <div className="grid grid-cols-7 gap-1 text-center sm:gap-1.5">
                {DAYS.map((d) => (
                  <div
                    key={d.label}
                    className={`rounded-lg border-2 py-1.5 text-[10px] font-extrabold sm:rounded-xl sm:py-2 sm:text-xs ${
                      d.active
                        ? "border-[#0a0a14] bg-emerald-300 text-[#0a0a14] shadow-[2px_2px_0_0_#0a0a14]"
                        : "border-dashed border-hairline bg-subtle text-muted"
                    }`}
                  >
                    <div>{d.label}</div>
                    <div className="mt-0.5 text-[9px] sm:text-[10px]">{d.active ? "✓" : "OFF"}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted">
                  <Users className="h-4 w-4 text-violet-600 dark:text-yellow-300" />
                  Direct Friends You Invite
                </span>
                <span className="font-mono-tabular rounded-xl border-2 border-[#0a0a14] bg-pink-200 px-3 py-1 text-lg font-extrabold text-[#0a0a14]">
                  {friends} Friends
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={friends}
                onChange={(e) => setFriends(Number(e.target.value))}
                aria-label="Number of invited friends"
                className="meme-slider w-full cursor-pointer"
              />
            </div>

            <div className="rounded-2xl border-2 border-[#0a0a14] bg-violet-600 p-5 text-white shadow-[4px_4px_0_0_#0a0a14]">
              <p className="text-xs font-extrabold uppercase tracking-wider text-yellow-300">
                Sample Level-1 Bonus ({l1Pct}% at $500 avg)
              </p>
              <p className="font-mono-tabular mt-1 text-3xl font-extrabold text-white">
                +{estTeamBonus.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT
              </p>
              <p className="mt-1 text-xs text-violet-100">
                Plus levels 2 through 7 flow directly into your dedicated Referral Wallet!
              </p>
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          <Link
            href="/register"
            className="meme-btn meme-btn-purple w-full justify-center text-base"
          >
            <Rocket className="h-5 w-5" />
            Start with {amount.toLocaleString()} USDT
            <ArrowRight className="h-4 w-4" />
          </Link>
          <p className="text-center text-[11px] text-muted">
            Illustrative preview only. Active plan rates are configurable and crypto returns are never guaranteed.
          </p>
        </div>
      </div>
    </div>
  );
}
