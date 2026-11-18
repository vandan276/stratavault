import Link from "next/link";
import { ShieldAlert, ShieldCheck } from "lucide-react";

export function PublicFooter() {
  return (
    <footer className="border-t border-hairline bg-surface text-muted">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-10 rounded-2xl border border-amber-600/20 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/5 dark:text-amber-200/90">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-semibold">
                Important Regulatory &amp; Risk Notice:
              </span>{" "}
              Digital asset services involve substantial risk of loss and are not
              guaranteed, insured, or risk-free. Products and referral incentives
              are offered strictly in eligible jurisdictions and remain inactive
              unless independently approved by licensed legal, financial, and
              compliance governance.
            </div>
          </div>
        </div>

        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-heading">
              <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-500" />
              <span className="font-display text-sm font-bold tracking-wide">
                STRATAVAULT
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Institutional cryptocurrency custody accounting, verified BEP20 &amp;
              TRC20 USDT settlement, and compliance-first investment governance.
            </p>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Platform
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/about" className="hover:text-heading">About Us</Link></li>
              <li><Link href="/products" className="hover:text-heading">Investment Products</Link></li>
              <li><Link href="/how-it-works" className="hover:text-heading">How It Works</Link></li>
              <li><Link href="/referral-programme" className="hover:text-heading">Referral Programme</Link></li>
              <li><Link href="/contact" className="hover:text-heading">Contact Us</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Legal &amp; Compliance
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/risk-disclosure" className="hover:text-heading">Risk Disclosure</Link></li>
              <li><Link href="/terms" className="hover:text-heading">Terms &amp; Conditions</Link></li>
              <li><Link href="/privacy" className="hover:text-heading">Privacy Policy</Link></li>
              <li><Link href="/aml-kyc-policy" className="hover:text-heading">AML &amp; KYC Policy</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-heading">
              Account Access
            </h4>
            <ul className="space-y-2 text-xs">
              <li><Link href="/login" className="hover:text-heading">Client Login</Link></li>
              <li><Link href="/register" className="hover:text-heading">Create Account</Link></li>
              <li><Link href="/forgot-password" className="hover:text-heading">Reset Password</Link></li>
              <li><Link href="/dashboard" className="hover:text-heading">Client Portal</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-hairline pt-6 text-xs sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} StrataVault Platform. All rights reserved.</p>
          <p className="font-mono-tabular text-muted">
            Settlement: USDT (BEP20 · TRC20) · Double-Entry Ledger
          </p>
        </div>
      </div>
    </footer>
  );
}
