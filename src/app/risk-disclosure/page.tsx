import { ShieldAlert } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function RiskDisclosurePage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
            Mandatory Legal Notice
          </p>
          <h1 className="font-display text-4xl font-bold text-heading">Risk Disclosure Statement</h1>
          <p className="text-sm text-muted">
            Last updated: November 2026 · Please read carefully prior to depositing assets or applying to any approved product.
          </p>
        </div>

        <Alert variant="destructive">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            High Risk Warning — Capital Loss Possible
          </AlertTitle>
          <AlertDescription className="mt-1 text-sm">
            Digital assets and structured cryptocurrency products involve substantial
            risk, including total loss of capital. Royalty 7 makes no guarantee
            of principal preservation or yield performance.
          </AlertDescription>
        </Alert>

        {[
          {
            title: "1. No Guaranteed or Risk-Free Returns",
            body: "No product, service, or distribution on Royalty 7 is guaranteed or risk-free. Illustrative methodologies or draft concepts are not binding offers and cannot be activated without licensed financial, legal, and compliance sign-off.",
          },
          {
            title: "2. Blockchain & Smart Contract Risk",
            body: "USDT settlements on BEP20 (BNB Smart Chain) depend on underlying decentralized consensus, smart contract execution, and validator finality. Sending assets via an unsupported network (such as TRC20) or incorrect token contract can result in irreversible loss.",
          },
          {
            title: "3. Regulatory & Jurisdictional Risk",
            body: "Digital asset regulations vary across jurisdictions and may change rapidly. Access to specific products or withdrawal functionality may be restricted or suspended where required by applicable sanctions or financial law.",
          },
          {
            title: "4. Operational, Liquidity & Custody Risk",
            body: "Market stress, counterparty failures, or security incidents may affect asset liquidity or distribution timing. Users are strongly encouraged to enable TOTP two-factor authentication and withdrawal address allowlisting.",
          },
        ].map((section) => (
          <Card key={section.title}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-body">{section.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </PublicShell>
  );
}
