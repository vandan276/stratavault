import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TermsPage() {
  const sections = [
    {
      title: "1. Eligibility & Jurisdictional Compliance",
      body: "Account access is restricted to individuals and entities in permitted jurisdictions who satisfy applicable age and regulatory requirements. Residents or nationals of sanctioned jurisdictions are strictly prohibited from registering or transacting.",
    },
    {
      title: "2. Account Security & Non-Transferability",
      body: "You are solely responsible for safeguarding login credentials and TOTP two-factor authentication devices. Suspicious login velocity triggers automatic temporary account locks and compliance reviews.",
    },
    {
      title: "3. Deposits, Confirmations & Incorrect Transfers",
      body: "Only USDT via officially supported BEP20 or TRC20 smart contracts and verified deposit addresses should be transferred. Deposits on unsupported chains, invalid contracts, or discrepant amounts are placed Under Review and may be unrecoverable.",
    },
    {
      title: "4. Investment Products & Non-Guarantee",
      body: "Access to investment products requires formal acceptance of each product's disclosure document. Nothing on StrataVault constitutes financial, legal, or tax advice, nor a guarantee of return.",
    },
    {
      title: "5. Withdrawals, Limits & Compliance Holds",
      body: "Withdrawals are subject to verified KYC status, TOTP verification, address allowlist cooling-off windows, sanctions screening, daily limits, and administrative compliance clearance.",
    },
    {
      title: "6. Ledger Finality & Reversals",
      body: "All accounting is recorded via an immutable double-entry ledger. Corrections are executed solely through formal reversal and compensating adjustment entries authorized by Finance or Super Admin roles.",
    },
  ];

  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
            Legal Agreement
          </p>
          <h1 className="font-display mt-1 text-4xl font-bold text-heading">
            Terms and Conditions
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
