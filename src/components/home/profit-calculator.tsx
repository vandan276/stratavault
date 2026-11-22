"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Calculator, CalendarDays, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";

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
    <div className="fintech-card w-full max-w-full overflow-hidden rounded-3xl">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-subtle/70 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0d2b14] text-[#b8f22c] dark:bg-[#b8f22c] dark:text-[#091a07]">
            <Calculator className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-heading">
              Allocation Estimator
            </p>
            <p className="text-[11px] text-muted">Illustrative weekday projection</p>
          </div>
        </div>

        <div className="inline-flex rounded-full border border-hairline bg-surface p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("roi")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all ${
              tab === "roi"
                ? "bg-[#0d2b14] text-[#d5fa69] dark:bg-[#b8f22c] dark:text-[#091a07]"
                : "text-muted hover:text-heading"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            ROI Wallet
          </button>
          <button
            type="button"
            onClick={() => setTab("team")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all ${
              tab === "team"
                ? "bg-[#0d2b14] text-[#d5fa69] dark:bg-[#b8f22c] dark:text-[#091a07]"
                : "text-muted hover:text-heading"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            7-Level Team
          </button>
        </div>
      </div>

      <div className="space-y-6 p-5 sm:p-7">
        {tab === "roi" ? (
          <>
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Principal Allocation
                </span>
                <span className="font-mono-tabular rounded-xl border border-hairline bg-subtle px-3.5 py-1.5 text-xl font-bold text-heading">
                  {amount.toLocaleString()} <span className="text-xs font-semibold text-muted">USDT</span>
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
                className="corp-slider w-full cursor-pointer"
              />

              <div className="flex flex-wrap items-center gap-2">
                {PRESETS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmount(val)}
                    className={`cursor-pointer rounded-full border px-3 py-1 font-mono-tabular text-xs font-semibold transition-all ${
                      amount === val
                        ? "border-[#0d2b14] bg-[#0d2b14] text-[#d5fa69] dark:border-[#b8f22c] dark:bg-[#b8f22c] dark:text-[#091a07]"
                        : "border-hairline bg-subtle text-body hover:border-[#166534]/40 hover:text-heading dark:hover:border-[#b8f22c]/40"
                    }`}
                  >
                    ${val.toLocaleString()}
                  </button>
                ))}
                <select
                  value={ratePct}
                  onChange={(e) => setRatePct(Number(e.target.value))}
                  aria-label="Illustrative daily rate"
                  className="ml-auto cursor-pointer rounded-full border border-hairline bg-subtle px-3 py-1 font-mono-tabular text-xs font-semibold text-heading focus:outline-none focus:ring-2 focus:ring-[#84cc16]/50"
                >
                  <option value={3}>3% Daily Sample</option>
                  <option value={5}>5% Daily Sample</option>
                  <option value={7}>7% Daily Sample</option>
                </select>
              </div>
            </div>

            {/* Output Metrics */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-hairline bg-subtle/75 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Per Weekday
                </p>
                <p className="font-mono-tabular mt-1.5 text-xl font-bold text-heading">
                  +{dailyRoi.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-[#166534] dark:text-[#b8f22c]">
                  USDT / day
                </p>
              </div>

              <div className="rounded-2xl border border-hairline bg-subtle/75 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  5 Weekdays
                </p>
                <p className="font-mono-tabular mt-1.5 text-xl font-bold text-heading">
                  +{weeklyRoi.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-[#166534] dark:text-[#b8f22c]">
                  USDT / week
                </p>
              </div>

              <div className="paynx-lime-card rounded-2xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0d3116]/75">
                  20 Weekdays
                </p>
                <p className="font-mono-tabular mt-1.5 text-xl font-extrabold text-[#091a07]">
                  +{total20Weekdays.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-[#0d3116]/80">
                  USDT projected
                </p>
              </div>
            </div>

            {/* Mon-Fri Schedule Strip */}
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                <CalendarDays className="h-3.5 w-3.5 text-[#166534] dark:text-[#b8f22c]" />
                Monday – Friday Automated Distribution Calendar
              </p>
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {DAYS.map((d) => (
                  <div
                    key={d.label}
                    className={`rounded-xl border py-2 text-[10px] font-semibold sm:text-xs ${
                      d.active
                        ? "border-[#166534]/25 bg-[#e6f8b5] text-[#0a2310] dark:border-[#b8f22c]/30 dark:bg-[#b8f22c]/15 dark:text-[#d5fa69]"
                        : "border-dashed border-hairline bg-subtle/40 text-muted"
                    }`}
                  >
                    <div>{d.label}</div>
                    <div className="mt-0.5 text-[9px] font-bold uppercase opacity-75">
                      {d.active ? "Active" : "Off"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  <Users className="h-4 w-4 text-[#166534] dark:text-[#b8f22c]" />
                  Direct Level-1 Referrals
                </span>
                <span className="font-mono-tabular rounded-xl border border-hairline bg-subtle px-3 py-1 text-base font-bold text-heading">
                  {friends} Members
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={friends}
                onChange={(e) => setFriends(Number(e.target.value))}
                aria-label="Number of invited members"
                className="corp-slider w-full cursor-pointer"
              />
            </div>

            <div className="paynx-obsidian-card rounded-2xl p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#b8f22c]">
                Illustrative Level-1 Commission ({l1Pct}% at $500 avg allocation)
              </p>
              <p className="font-mono-tabular mt-2 text-3xl font-extrabold text-white">
                +{estTeamBonus.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#a8bd9b]">
                Additional commissions across Levels 2 through 7 are tracked and credited
                automatically into your segregated Referral Wallet.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          <Button size="lg" className="w-full" asChild>
            <Link href="/register">
              Allocate {amount.toLocaleString()} USDT
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <p className="text-center text-[11px] text-muted">
            Illustrative projection only. Plan rates are governed by active terms and digital asset returns are not guaranteed.
          </p>
        </div>
      </div>
    </div>
  );
}
