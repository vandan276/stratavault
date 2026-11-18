import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BookCheck,
  CheckCircle2,
  ChevronDown,
  Crown,
  Database,
  FileCheck2,
  GlobeLock,
  Layers,
  Lock,
  Network,
  Scale,
} from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { RoyaltyLogo } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "Are any investment returns guaranteed or risk-free?",
    a: "No. Royalty 7 never guarantees investment returns or protects against digital asset, market, or protocol risk. Every product must pass licensed legal, financial sustainability, and independent funding-source verification before activation.",
  },
  {
    q: "Which cryptocurrency assets and networks are currently supported?",
    a: "Royalty 7 supports Tether (USDT) across two independently verified networks: BNB Smart Chain (BEP20) and TRON (TRC20), with architecture designed to add audited assets in future phases.",
  },
  {
    q: "How are client deposits verified and accounted for?",
    a: "Client-supplied transaction hashes or amounts are never trusted blindly. Background verification services query blockchain nodes directly to validate token contract addresses, destination addresses, network identifiers, and required confirmation thresholds before posting to our immutable double-entry ledger.",
  },
  {
    q: "How does the dual-wallet withdrawal and security process work?",
    a: "Royalty 7 maintains segregated ROI and Referral wallets alongside your main USDT balance. Withdrawals support allowlisted addresses with cooling-off enforcement, sanctions screening, and administrative review prior to settlement.",
  },
  {
    q: "How is the Referral Programme governed?",
    a: "Referral levels are governed by Super Admin policy controls and transparent ledger attribution. Rewards are tracked in your dedicated Referral Wallet with full audit history.",
  },
];

export default async function HomePage() {
  const { approvedProducts, networks } = await getPublicSiteData();

  return (
    <PublicShell>
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden border-b border-hairline fintech-hero-glow">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 lg:col-span-7">
              <Badge
                variant="default"
                className="border-amber-400/40 bg-indigo-600/10 px-3.5 py-1.5 text-indigo-700 dark:border-amber-400/30 dark:bg-indigo-500/15 dark:text-amber-300"
              >
                <Crown className="h-3.5 w-3.5 text-amber-500" />
                Royalty 7 · Double-Entry Ledger · Multi-Network USDT
              </Badge>
              <h1 className="font-display text-4xl font-bold tracking-tight text-heading sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
                Institutional{" "}
                <span className="royalty-accent">Crypto Custody</span> &amp;
                Structured Wealth Governance
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-body sm:text-lg">
                Royalty 7 unites immutable double-entry ledger accounting,
                independent BEP20 &amp; TRC20 on-chain verification, segregated
                ROI &amp; Referral wallets, and weekday distribution governance.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button size="lg" className="ring-1 ring-amber-400/30" asChild>
                  <Link href="/register">
                    Open Royalty 7 Account
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <Link href="/products">Explore Approved Products</Link>
                </Button>
                <Button size="lg" variant="ghost" asChild>
                  <Link href="/risk-disclosure">Risk Disclosure</Link>
                </Button>
              </div>
            </div>

            {/* Clean Architectural Summary Card */}
            <div className="lg:col-span-5">
              <Card className="overflow-hidden border-indigo-500/20 shadow-lg shadow-indigo-950/5 dark:shadow-indigo-950/40">
                <CardHeader className="border-b border-hairline bg-gradient-to-br from-indigo-50/70 via-surface to-amber-50/30 pb-4 dark:from-indigo-950/40 dark:via-surface dark:to-amber-950/10">
                  <div className="mb-3 flex justify-center border-b border-hairline/70 pb-4">
                    <RoyaltyLogo priority className="h-28 w-auto sm:h-32 drop-shadow-md" />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      Royalty 7 Core Architecture
                    </span>
                    <Badge variant="verified">Auditable Core</Badge>
                  </div>
                  <CardTitle className="pt-1 text-lg">
                    Real-Time Financial Controls
                  </CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-hairline pt-2 text-sm">
                  {[
                    {
                      icon: Database,
                      label: "Accounting Invariant",
                      value: "Dual-Wallet Double-Entry Ledger",
                      sub: "Dedicated ROI & Referral sub-ledgers",
                    },
                    {
                      icon: Network,
                      label: "Settlement Rails",
                      value: "USDT (BEP20 · TRC20)",
                      sub: "Independent RPC confirmation checks",
                    },
                    {
                      icon: GlobeLock,
                      label: "Security & Screening",
                      value: "Sanctions + Allowlist + RLS",
                      sub: "Jurisdiction & cooling-off enforcement",
                    },
                    {
                      icon: Scale,
                      label: "Distribution Policy",
                      value: "Mon–Fri Governed Schedule",
                      sub: "No Saturday/Sunday interest accrual",
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-start justify-between gap-4 py-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 rounded-lg bg-subtle p-2 text-blue-600 dark:text-blue-400">
                          <item.icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs text-muted">{item.label}</p>
                          <p className="font-medium text-heading">{item.value}</p>
                          <p className="text-xs text-muted">{item.sub}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Platform Introduction */}
      <section className="bg-surface py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Platform Architecture
            </p>
            <h2 className="font-display text-3xl font-bold text-heading">
              Built Around Financial Integrity, Not Speculative Promises
            </h2>
            <p className="text-sm leading-relaxed text-body sm:text-base">
              Every balance displayed in Royalty 7 reconciles against immutable
              debit and credit ledger legs. Client funds remain segregated from
              revenue pools, and no offering activates without verified clearance.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Segregated Sub-Ledgers",
                desc: "Available, pending, restricted, and invested principal accounts tracked independently.",
                icon: Layers,
              },
              {
                title: "Zero Principal Recycling",
                desc: "Distributions cannot draw from client deposits or principal pools under any condition.",
                icon: BookCheck,
              },
              {
                title: "TOTP & Allowlisting",
                desc: "Authenticator 2FA, login IP logging, and 24-hour cooling-off on new withdrawal addresses.",
                icon: Lock,
              },
              {
                title: "Immutable Auditability",
                desc: "Append-only administrative and security logs across every ledger state transition.",
                icon: Activity,
              },
            ].map((item) => (
              <Card key={item.title} className="bg-canvas/50">
                <CardHeader className="pb-2">
                  <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <item.icon className="h-4 w-4" />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Approved Investment Products */}
      <section className="py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Product Registry
              </p>
              <h2 className="font-display mt-1 text-3xl font-bold text-heading">
                Approved Investment Products
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-body">
                Only products that have completed legal, financial, and funding
                source governance approvals appear below.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link href="/products">View Product Governance</Link>
            </Button>
          </div>

          <div className="mt-8">
            {approvedProducts.length === 0 ? (
              <Alert variant="info">
                <AlertTitle className="flex items-center gap-2 text-sm">
                  <Scale className="h-4 w-4" />
                  Product Offerings Currently Under Regulatory &amp; Legal Review
                </AlertTitle>
                <AlertDescription className="mt-1.5 text-sm">
                  No investment products are currently open for public subscription.
                  Proposed commercial structures remain in an inactive draft state
                  pending licensed legal, financial sustainability, and verified
                  external funding approval. You may register, complete KYC
                  verification, and manage USDT custody wallets in advance.
                </AlertDescription>
              </Alert>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {approvedProducts.map((prod) => (
                  <Card key={prod.id}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <Badge variant="verified">Approved &amp; Active</Badge>
                        <span className="text-xs font-medium uppercase text-muted">
                          Risk: {prod.risk_classification}
                        </span>
                      </div>
                      <CardTitle className="pt-2 text-lg">{prod.name}</CardTitle>
                      <CardDescription>{prod.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted">Allocation Range</span>
                        <span className="font-mono-tabular font-medium text-heading">
                          {formatUsdt(prod.minimum_investment)} – {formatUsdt(prod.maximum_investment)} {prod.currency}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Term / Cadence</span>
                        <span className="text-body">
                          {prod.duration_days} days · {prod.distribution_frequency}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Methodology</span>
                        <span className="text-right text-body">
                          {prod.approved_return_methodology}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. How the Platform Works */}
      <section className="bg-surface py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Operational Lifecycle
            </p>
            <h2 className="font-display mt-1 text-3xl font-bold text-heading">
              How Royalty 7 Works
            </h2>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Open Your Client Account",
                body: "Register with jurisdiction screening and email verification to receive your unique Member ID and dual ROI & Referral wallets.",
              },
              {
                step: "02",
                title: "Fund via BEP20 or TRC20",
                body: "Select USDT and your preferred network. Transfers are independently verified on-chain for token contract and confirmations.",
              },
              {
                step: "03",
                title: "Allocate to Approved Products",
                body: "Review risk disclosures, submit applications for active products, and track Mon–Fri ROI schedules and maturity dates.",
              },
              {
                step: "04",
                title: "Compliance-Reviewed Payouts",
                body: "Request withdrawals to allowlisted addresses with cooling-off checks, sanctions screening, and administrative settlement.",
              },
            ].map((item) => (
              <Card key={item.step} className="bg-canvas/50">
                <CardHeader className="pb-2">
                  <span className="font-mono-tabular text-xs font-semibold text-blue-600 dark:text-blue-400">
                    STEP {item.step}
                  </span>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted">{item.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Supported Cryptocurrency Networks */}
      <section className="py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Blockchain Rails
            </p>
            <h2 className="font-display text-3xl font-bold text-heading">
              Supported USDT Settlement Networks
            </h2>
            <p className="max-w-2xl text-sm text-body">
              Each network is monitored independently with strict smart-contract
              verification to prevent cross-chain confusion or spoofing.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Network className="h-5 w-5 text-amber-500" />
                    <CardTitle>{networks?.BEP20.name ?? "BNB Smart Chain (BEP20)"}</CardTitle>
                  </div>
                  <Badge variant="verified">Active Rail</Badge>
                </div>
                <CardDescription>
                  EVM-verified BEP20 USDT Transfer event log inspection
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-hairline pb-2.5">
                  <span className="text-muted">Asset</span>
                  <span className="font-medium text-heading">USDT (BEP20)</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-hairline pb-2.5">
                  <span className="text-muted">Contract</span>
                  <span className="font-mono-tabular text-xs text-heading break-all">
                    {networks?.BEP20.contract ?? "0x55d398326f99059fF775485246999027B3197955"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Required Confirmations</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {networks?.BEP20.requiredConfirmations ?? 15} blocks
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Network className="h-5 w-5 text-red-500" />
                    <CardTitle>{networks?.TRC20.name ?? "TRON Network (TRC20)"}</CardTitle>
                  </div>
                  <Badge variant="verified">Active Rail</Badge>
                </div>
                <CardDescription>
                  Dedicated TronGrid TRC20 smart-contract receipt verification
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-hairline pb-2.5">
                  <span className="text-muted">Asset</span>
                  <span className="font-medium text-heading">USDT (TRC20)</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-hairline pb-2.5">
                  <span className="text-muted">Contract</span>
                  <span className="font-mono-tabular text-xs text-heading break-all">
                    {networks?.TRC20.contract ?? "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Required Confirmations</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {networks?.TRC20.requiredConfirmations ?? 19} blocks
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 6 & 7. Security & Compliance */}
      <section className="bg-surface py-20 border-b border-hairline">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-2">
            <Card className="bg-canvas/50">
              <CardHeader>
                <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                  <Lock className="h-5 w-5" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Security Controls
                  </span>
                </div>
                <CardTitle className="text-xl">Defense-in-Depth Custody &amp; Auth</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-body">
                {[
                  "Database Row Level Security (RLS) isolates every client record at the PostgreSQL layer.",
                  "Private signing keys are strictly excluded from application source code and standard tables.",
                  "Salted scrypt credential hashing, HTTP-only signed sessions, and automated brute-force lockout.",
                  "AES-256-GCM encrypted sensitive payload storage strictly isolated from public web directories.",
                ].map((line) => (
                  <div key={line} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{line}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-canvas/50">
              <CardHeader>
                <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
                  <FileCheck2 className="h-5 w-5" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Compliance Governance
                  </span>
                </div>
                <CardTitle className="text-xl">Regulatory, AML &amp; Risk Standards</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-body">
                {[
                  "Automated jurisdiction restriction checks at registration, product application, and withdrawal.",
                  "Sanctions screening, AML velocity alerts, under/overpayment detection, and SAR escalation workflows.",
                  "Strict RBAC separating Super Admin, Finance, Compliance Officer, Support, and Read-Only Auditor.",
                  "Complete risk disclosures required prior to submitting any investment application.",
                ].map((line) => (
                  <div key={line} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>{line}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 8. Frequently Asked Questions (Clean Expandable Accordion) */}
      <section className="py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Transparency
            </p>
            <h2 className="font-display mt-1 text-3xl font-bold text-heading">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="mt-10 divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {FAQS.map((item, idx) => (
              <details
                key={item.q}
                open={idx === 0}
                className="group p-6"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-semibold text-heading">
                  <span>{item.q}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-body">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
