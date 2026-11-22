import Link from "next/link";
import { ShieldAlert } from "lucide-react";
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
    <footer className="border-t border-hairline bg-surface text-muted">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <BrandMark subtitle="Capital & Digital Assets" />
            <p className="max-w-sm text-sm leading-relaxed text-body">
              Structured USDT capital allocation across cryptocurrency and international
              commodity markets — engineered with automated weekday settlements and segregated
              ROI &amp; Referral wallets.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["USDT BEP-20", "BTC", "ETH", "GOLD", "SILVER", "CRUDE OIL"].map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-hairline bg-subtle px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-wide text-heading"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="mb-3.5 text-xs font-semibold uppercase tracking-[0.14em] text-heading">
                {col.title}
              </h4>
              <ul className="space-y-2.5 text-sm">
                {col.links.map(([href, label]) => (
                  <li key={href}>
                    <Link
                      href={href ?? "/"}
                      className="text-body transition-colors hover:text-[#166534] dark:hover:text-[#b8f22c]"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex items-start gap-3 rounded-2xl border border-hairline bg-subtle/70 p-4 text-xs leading-relaxed">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#b8f22c]" />
          <p>
            <span className="font-semibold text-heading">Risk &amp; Commitment Notice:</span>{" "}
            Trading in digital assets and commodities involves market risk and returns are not
            guaranteed. Deposits are non-refundable — only profits credited to your ROI Wallet and
            approved rewards in your Referral Wallet are withdrawable. Review our{" "}
            <Link
              href="/risk-disclosure"
              className="font-medium text-heading underline decoration-hairline underline-offset-4 hover:text-[#166534] dark:hover:text-[#b8f22c]"
            >
              Risk Disclosure
            </Link>{" "}
            and{" "}
            <Link
              href="/terms"
              className="font-medium text-heading underline decoration-hairline underline-offset-4 hover:text-[#166534] dark:hover:text-[#b8f22c]"
            >
              Terms &amp; Conditions
            </Link>{" "}
            prior to depositing.
          </p>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-hairline pt-6 text-xs sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Royalty 7. All rights reserved.</p>
          <p className="font-mono-tabular text-[11px] text-muted">
            Settlement Network: BNB Smart Chain (BEP-20)
          </p>
        </div>
      </div>
    </footer>
  );
}
