import Link from "next/link";
import { Info } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";

export function PublicFooter() {
  return (
    <footer className="border-t border-hairline bg-surface text-muted">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandMark subtitle="Invest • Earn • Grow" />
            <p className="text-xs leading-relaxed text-muted">
              Simple, transparent USDT wealth management with instant plan
              activation, dedicated ROI &amp; Referral wallets, and automatic
              BEP20 &amp; TRC20 deposit tracking.
            </p>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Explore
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/products" className="hover:text-heading transition-colors">Investment Plans</Link></li>
              <li><Link href="/how-it-works" className="hover:text-heading transition-colors">How It Works</Link></li>
              <li><Link href="/referral-programme" className="hover:text-heading transition-colors">Refer &amp; Earn</Link></li>
              <li><Link href="/about" className="hover:text-heading transition-colors">About Royalty 7</Link></li>
              <li><Link href="/contact" className="hover:text-heading transition-colors">Help &amp; Contact</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Policies
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/risk-disclosure" className="hover:text-heading transition-colors">Risk Disclosure</Link></li>
              <li><Link href="/terms" className="hover:text-heading transition-colors">Terms of Use</Link></li>
              <li><Link href="/privacy" className="hover:text-heading transition-colors">Privacy Policy</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Member Portal
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/register" className="hover:text-heading transition-colors">Create Free Account</Link></li>
              <li><Link href="/login" className="hover:text-heading transition-colors">Sign In</Link></li>
              <li><Link href="/dashboard" className="hover:text-heading transition-colors">My Dashboard</Link></li>
              <li><Link href="/forgot-password" className="hover:text-heading transition-colors">Reset Password</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 rounded-xl border border-hairline bg-subtle/60 p-3.5 text-[11px] leading-relaxed text-muted">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-amber-400" />
            <p>
              <span className="font-semibold text-heading">Risk Note:</span>{" "}
              Digital asset plans carry market risk and returns are not guaranteed.
              Please review the plan terms and{" "}
              <Link href="/risk-disclosure" className="underline hover:text-heading">
                Risk Disclosure
              </Link>{" "}
              before investing.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-start justify-between gap-4 border-t border-hairline pt-6 text-xs sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Royalty 7. All rights reserved.</p>
          <p className="font-mono-tabular text-muted">
            USDT Networks: BEP20 &amp; TRC20 · Mon–Fri Payout Schedule
          </p>
        </div>
      </div>
    </footer>
  );
}
