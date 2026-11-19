import Link from "next/link";
import { Info } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";

export function PublicFooter() {
  return (
    <footer className="border-t border-amber-400/20 bg-[#050a1b] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandMark subtitle="Invest • Earn • Grow" inverted />
            <p className="text-xs leading-relaxed text-slate-400">
              Simple, transparent USDT wealth management with instant plan
              activation, dedicated ROI &amp; Referral wallets, and automatic
              BEP20 &amp; TRC20 deposit tracking.
            </p>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-amber-300">
              Explore
            </h4>
            <ul className="space-y-2 text-xs text-slate-300">
              <li><Link href="/products" className="hover:text-amber-300 transition-colors">Investment Plans</Link></li>
              <li><Link href="/how-it-works" className="hover:text-amber-300 transition-colors">How It Works</Link></li>
              <li><Link href="/referral-programme" className="hover:text-amber-300 transition-colors">Refer &amp; Earn</Link></li>
              <li><Link href="/about" className="hover:text-amber-300 transition-colors">About Royalty 7</Link></li>
              <li><Link href="/contact" className="hover:text-amber-300 transition-colors">Help &amp; Contact</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-amber-300">
              Policies
            </h4>
            <ul className="space-y-2 text-xs text-slate-300">
              <li><Link href="/risk-disclosure" className="hover:text-amber-300 transition-colors">Risk Disclosure</Link></li>
              <li><Link href="/terms" className="hover:text-amber-300 transition-colors">Terms of Use</Link></li>
              <li><Link href="/privacy" className="hover:text-amber-300 transition-colors">Privacy Policy</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-amber-300">
              Member Portal
            </h4>
            <ul className="space-y-2 text-xs text-slate-300">
              <li><Link href="/register" className="hover:text-amber-300 transition-colors">Create Free Account</Link></li>
              <li><Link href="/login" className="hover:text-amber-300 transition-colors">Sign In</Link></li>
              <li><Link href="/dashboard" className="hover:text-amber-300 transition-colors">My Dashboard</Link></li>
              <li><Link href="/forgot-password" className="hover:text-amber-300 transition-colors">Reset Password</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 rounded-xl border border-white/10 bg-white/5 p-3.5 text-[11px] leading-relaxed text-slate-300">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <p>
              <span className="font-semibold text-white">Risk Note:</span>{" "}
              Digital asset plans carry market risk and returns are not guaranteed.
              Please review the plan terms and{" "}
              <Link href="/risk-disclosure" className="text-amber-300 underline hover:text-amber-200">
                Risk Disclosure
              </Link>{" "}
              before investing.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Royalty 7. All rights reserved.</p>
          <p className="font-mono-tabular text-slate-400">
            USDT Networks: BEP20 &amp; TRC20 · Mon–Fri Payout Schedule
          </p>
        </div>
      </div>
    </footer>
  );
}
