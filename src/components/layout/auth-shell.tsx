import Image from "next/image";
import Link from "next/link";
import { CalendarClock, Layers, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/theme/theme-toggle";

const POINTS = [
  { icon: ShieldCheck, title: "BEP-20 settlement", copy: "Unique deposit addresses with 15-block confirmation tracking." },
  { icon: Layers, title: "Segregated wallets", copy: "ROI and Referral balances kept in a double-entry ledger." },
  { icon: CalendarClock, title: "Weekday credits", copy: "Automated Mon–Fri distributions at 12:00 AM IST." },
];

/**
 * Split-screen shell for sign-in, registration and account recovery.
 * Left: the form. Right (lg+): an always-dark brand panel.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[1fr_minmax(0,0.95fr)]">
      <div className="relative flex min-w-0 flex-col">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-0 bg-[radial-gradient(700px_380px_at_50%_-10%,rgba(47,76,240,0.12),transparent_70%)] dark:bg-[radial-gradient(700px_380px_at_50%_-10%,rgba(47,76,240,0.22),transparent_70%)]"
        />
        <header className="relative flex items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" aria-label="Royalty 7 home">
            <BrandMark />
          </Link>
          <ThemeToggle />
        </header>

        <main className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
          <div className="lux-rise w-full">{children}</div>
        </main>

        <footer className="relative flex flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted sm:px-8">
          <p>© {new Date().getFullYear()} Royalty 7</p>
          <div className="flex gap-4">
            <Link href="/terms" className="hover:text-heading">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-heading">
              Privacy
            </Link>
            <Link href="/risk-disclosure" className="hover:text-heading">
              Risk disclosure
            </Link>
          </div>
        </footer>
      </div>

      <aside className="relative m-3 hidden overflow-hidden rounded-[2rem] bg-navy-950 text-snow lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_500px_at_100%_0%,rgba(47,76,240,0.4),transparent_65%),radial-gradient(600px_400px_at_0%_100%,rgba(227,185,85,0.16),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_80%_70%_at_70%_20%,#000,transparent)]"
        />

        <div className="relative p-12 xl:p-16">
          <Image
            src="/royalty7-mark.png"
            alt=""
            width={120}
            height={120}
            className="lux-levitate h-24 w-24 object-contain drop-shadow-[0_16px_40px_rgba(227,185,85,0.35)]"
          />
          <h2 className="mt-10 max-w-md font-display text-4xl font-semibold leading-[1.05] tracking-[-0.045em] xl:text-5xl">
            Your USDT portfolio,{" "}
            <span className="font-serif-display italic text-gold">in one ledger.</span>
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate">
            Deposit over BNB Smart Chain, activate structured plans, and follow every credit and
            payout with full auditability.
          </p>
        </div>

        <div className="relative space-y-3 p-12 pt-0 xl:p-16 xl:pt-0">
          {POINTS.map((p) => (
            <div
              key={p.title}
              className="flex items-start gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/12 text-gold">
                <p.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">{p.title}</p>
                <p className="mt-0.5 text-[13px] text-slate">{p.copy}</p>
              </div>
            </div>
          ))}
          <p className="pt-3 text-[11px] leading-relaxed text-slate/80">
            Digital asset and commodity trading involves market risk. Returns are not guaranteed
            and deposits are non-refundable.
          </p>
        </div>
      </aside>
    </div>
  );
}
