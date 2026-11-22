import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PrivacyPolicyPage() {
  const sections = [
    {
      title: "1. Information Collected",
      body: "We collect account registration details (name, email, phone number, country), identity verification records (KYC document metadata, encrypted document files, sanctions screening results), device/IP session security logs, and blockchain transaction records.",
    },
    {
      title: "2. Encryption & Credential Protection",
      body: "Passwords are hashed with salted scrypt and are never visible to any administrator. Sensitive KYC identity numbers, residential addresses, TOTP secrets, and uploaded identity files are encrypted using AES-256-GCM.",
    },
    {
      title: "3. Data Isolation & Referral Privacy",
      body: "PostgreSQL Row Level Security (RLS) restricts client data access to the authenticated owner and authorized administrative roles. Downstream referral tree views omit personally identifiable information (PII) of other clients.",
    },
    {
      title: "4. Retention & Regulatory Disclosures",
      body: "Financial ledger records, AML alerts, and immutable audit logs are retained in accordance with statutory financial recordkeeping and anti-money-laundering obligations.",
    },
    {
      title: "5. Deposits Are Non-Refundable — Only Profits Are Withdrawable",
      body: "All USDT deposits made to Royalty 7 are final and non-refundable. Your deposited principal is committed to the trading program and cannot be withdrawn or returned. Only the profits credited to your account — ROI earnings in your ROI Wallet and approved referral rewards in your Referral Wallet — are available for withdrawal, subject to the 10 USDT minimum and round-step amounts. Please deposit only what you are comfortable committing permanently.",
    },
  ];

  return (
    <PublicShell>
      <PageHero
        sticker="Data Protection"
        title="Privacy"
        highlight="Policy"
        subtitle="Effective Date: November 2026 · How Royalty 7 safeguards client credentials, encrypted identity records, and double-entry ledger data."
      />
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-14 sm:px-6 lg:px-8">
        {sections.map((s) => (
          <Card key={s.title}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{s.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-body">{s.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </PublicShell>
  );
}
