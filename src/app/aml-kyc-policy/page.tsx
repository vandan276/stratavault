import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AmlKycPolicyPage() {
  const sections = [
    {
      title: "1. Know Your Customer (KYC) Verification",
      body: "All clients must submit valid government-issued photo identification, selfie verification, residential jurisdiction details, and proof of address prior to accessing full withdrawal privileges or regulated investment allocations.",
    },
    {
      title: "2. Jurisdictional Restrictions & Sanctions Screening",
      body: "StrataVault enforces automated jurisdiction gating during registration, product application, and withdrawal processing. Wallet addresses and client profiles are screened against configured sanctions lists and elevated-risk watchlists.",
    },
    {
      title: "3. Transaction Risk Monitoring",
      body: "Deposits and withdrawals undergo continuous automated risk scoring covering velocity spikes, underpayment/overpayment anomalies, wrong-network deposits, and irregular referral or login activity.",
    },
    {
      title: "4. Suspicious Activity Reporting (SAR) & Holds",
      body: "Compliance Officers retain authority to place accounts or transactions Under Review, restrict balances, suspend accounts, and escalate alerts to formal SAR documentation where legally mandated.",
    },
  ];

  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
            Financial Crime Prevention
          </p>
          <h1 className="font-display mt-1 text-4xl font-bold text-heading">
            AML &amp; KYC Compliance Policy
          </h1>
          <p className="mt-2 text-sm text-muted">Effective Date: November 2026</p>
        </div>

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
