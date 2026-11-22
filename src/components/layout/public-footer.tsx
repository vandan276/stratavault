import Link from "next/link";
import { Info } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";

export function PublicFooter() {
  return (
    <footer className="border-t-2 border-[#0a0a14] bg-white text-muted dark:border-amber-400/60 dark:bg-[#05060f]">
      {/* Footer marquee */}
      <div className="overflow-hidden border-b-2 border-[#0a0a14] bg-violet-600 py-2.5 text-white dark:border-amber-400/60">
        <div className="meme-marquee-track gap-10 text-sm font-extrabold uppercase tracking-wider">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex gap-10 pr-10">
              <span>👑 Royalty 7</span><span>💰 Invest</span><span>📈 Earn</span><span>🚀 Grow</span>
              <span>🪙 USDT BEP20</span><span>⚡ BSC Mainnet</span><span>🗓️ Mon–Fri Payouts</span><span>🤝 7-Level Rewards</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandMark subtitle="Invest • Earn • Grow" />
            <p className="text-sm leading-relaxed">
              Your USDT, put to work in crypto and international commodity markets — with
              Mon–Fri profit credits and separate ROI &amp; Referral wallets.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["BTC", "ETH", "GOLD", "SILVER", "CRUDE OIL"].map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-hairline bg-subtle px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-heading"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
          {[
            { title: "Explore", links: [["/products", "Plans"], ["/how-it-works", "How It Works"], ["/referral-programme", "Refer & Earn"], ["/about", "About"], ["/contact", "Contact"]] },
            { title: "Policies", links: [["/risk-disclosure", "Risk Disclosure"], ["/terms", "Terms of Use"], ["/privacy", "Privacy Policy"]] },
            { title: "Members", links: [["/register", "Create Account"], ["/login", "Sign In"], ["/dashboard", "My Dashboard"], ["/forgot-password", "Reset Password"]] },
          ].map((col) => (
            <div key={col.title}>
              <h4 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-heading">{col.title}</h4>
              <ul className="space-y-2 text-sm">
                {col.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href ?? "/"} className="font-medium hover:text-violet-600 dark:hover:text-yellow-300">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-start gap-2 rounded-2xl border-2 border-dashed border-hairline p-4 text-xs leading-relaxed">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-yellow-300" />
          <p>
            <span className="font-bold text-heading">Risk Note:</span> Trading in crypto and
            commodities carries market risk and returns are not guaranteed. Deposits are
            non-refundable — only profits can be withdrawn. Please read the{" "}
            <Link href="/risk-disclosure" className="underline">Risk Disclosure</Link> and{" "}
            <Link href="/privacy" className="underline">Privacy Policy</Link> before investing.
          </p>
        </div>

        <p className="mt-6 text-xs">© {new Date().getFullYear()} Royalty 7. All rights reserved.</p>
      </div>
    </footer>
  );
}
