import Link from "next/link";
import { ArrowUpRight, ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";

const FOOTER_COLUMNS = [
  {
    title: "Platform",
    links: [
      ["/products", "Investment Plans"],
      ["/how-it-works", "How It Works"],
      ["/referral-programme", "Referral Program"],
      ["/about", "About Royalty 7"],
      ["/contact", "Client Support"],
    ],
  },
  {
    title: "Governance & Legal",
    links: [
      ["/risk-disclosure", "Risk Disclosure"],
      ["/terms", "Terms & Conditions"],
      ["/privacy", "Privacy Policy"],
      ["/aml-kyc-policy", "AML & KYC Policy"],
    ],
  },
  {
    title: "Client Access",
    links: [
      ["/register", "Open Client Account"],
      ["/login", "Member Sign In"],
      ["/dashboard", "Client Portal"],
      ["/forgot-password", "Account Recovery"],
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="relative overflow-hidden bg-navy-950 text-slate">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(800px_360px_at_50%_0%,rgba(47,76,240,0.18),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-px max-w-4xl bg-gradient-to-r from-transparent via-gold/60 to-transparent"
      />
      <div className="relative mx-auto max-w-7xl px-4 pt-20 pb-10 sm:px-6 lg:px-8">
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <BrandMark subtitle="Capital & Digital Assets" inverted />
            <p className="max-w-sm text-sm leading-relaxed text-slate">
              Structured USDT capital allocation across cryptocurrency and international
              commodity markets — engineered with automated weekday settlements and segregated
              ROI &amp; Referral wallets.
            </p>
            <Link
              href="/register"
              className="group inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] py-1.5 pr-4 pl-1.5 text-sm font-medium text-snow transition-colors hover:bg-white/[0.08]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold text-on-gold">
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:rotate-45" />
              </span>
              Open a client account
            </Link>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title} className="lg:col-span-2">
              <h4 className="mb-5 font-mono-tabular text-[11px] font-medium uppercase tracking-[0.18em] text-slate/70">
                {col.title}
              </h4>
              <ul className="space-y-3 text-sm">
                {col.links.map(([href, label]) => (
                  <li key={href}>
                    <Link
                      href={href ?? "/"}
                      className="text-slate transition-colors hover:text-snow"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-xs leading-relaxed">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <p>
            <span className="font-semibold text-snow">Risk &amp; Commitment Notice:</span>{" "}
            Trading in digital assets and commodities involves market risk and returns are not
            guaranteed. Deposits are non-refundable — only profits credited to your ROI Wallet and
            approved rewards in your Referral Wallet are withdrawable. Review our{" "}
            <Link
              href="/risk-disclosure"
              className="font-medium text-snow underline decoration-white/20 underline-offset-4 hover:text-gold"
            >
              Risk Disclosure
            </Link>{" "}
            and{" "}
            <Link
              href="/terms"
              className="font-medium text-snow underline decoration-white/20 underline-offset-4 hover:text-gold"
            >
              Terms &amp; Conditions
            </Link>{" "}
            prior to depositing.
          </p>
        </div>

        <p
          aria-hidden="true"
          className="mt-16 select-none bg-gradient-to-b from-white/[0.12] to-transparent bg-clip-text text-center font-serif-display text-[19vw] leading-[1.05] pb-[0.08em] italic text-transparent lg:text-[15rem]"
        >
          Royalty 7
        </p>

        <div className="mt-4 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Royalty 7. All rights reserved.</p>
          <p className="inline-flex items-center gap-2 font-mono-tabular text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Settlement network: BNB Smart Chain (BEP-20)
          </p>
        </div>
      </div>
    </footer>
  );
}
