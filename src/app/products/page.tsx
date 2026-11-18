import Link from "next/link";
import { FileText, Scale, ShieldAlert } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicSiteData } from "@/lib/data/public-queries";
import { formatUsdt } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const { approvedProducts } = await getPublicSiteData();

  return (
    <PublicShell>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
            Investment Product Registry
          </p>
          <h1 className="font-display text-4xl font-bold text-heading">
            Approved Investment Products
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-body">
            Only investment products that have passed formal legal, financial
            sustainability, and independent revenue-funding model approvals are
            listed for client subscription.
          </p>
        </div>

        <Alert variant="warning">
          <AlertTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Non-Guarantee &amp; Principal Risk Notice
          </AlertTitle>
          <AlertDescription className="mt-1">
            StrataVault does not offer guaranteed or risk-free returns. Draft or
            proposed product concepts are withheld from active distribution until
            approved by licensed legal and compliance officers.
          </AlertDescription>
        </Alert>

        {approvedProducts.length === 0 ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  No Products Currently Open for Public Subscription
                </CardTitle>
                <Badge variant="warning">Governance Review Active</Badge>
              </div>
              <CardDescription>
                All proposed product templates are currently stored as inactive
                internal drafts awaiting independent legal, financial, and
                external funding verification.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-body">
              <p>
                Before any product appears in this registry, StrataVault enforces a
                database-level activation gate requiring:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted">
                <li>Signed licensed legal review and jurisdictional eligibility verification.</li>
                <li>Independent financial sustainability modeling and risk classification.</li>
                <li>Attested external revenue funding pool (principal recycling strictly forbidden).</li>
                <li>Published Product Risk Disclosure document requiring explicit investor acknowledgment.</li>
              </ul>
              <div className="pt-2 flex flex-wrap gap-3">
                <Button asChild>
                  <Link href="/register">Open &amp; Verify Account</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/risk-disclosure">Read Full Risk Disclosure</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {approvedProducts.map((product) => (
              <Card key={product.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Badge variant="verified">Approved &amp; Active</Badge>
                    <Badge variant="secondary" className="uppercase">
                      Risk: {product.risk_classification}
                    </Badge>
                  </div>
                  <CardTitle className="pt-2 text-xl">{product.name}</CardTitle>
                  <CardDescription>{product.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-subtle/60 p-4">
                    <div>
                      <p className="text-xs text-muted">Minimum / Maximum</p>
                      <p className="font-mono-tabular mt-0.5 font-medium text-heading">
                        {formatUsdt(product.minimum_investment)} – {formatUsdt(product.maximum_investment)} {product.currency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Duration &amp; Cadence</p>
                      <p className="mt-0.5 text-heading">
                        {product.duration_days} Days · {product.distribution_frequency}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Principal Policy</p>
                      <p className="mt-0.5 text-heading capitalize">
                        {product.principal_repayment_policy.replace(/_/g, " ")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Return Methodology</p>
                      <p className="mt-0.5 text-heading">{product.approved_return_methodology}</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-hairline p-3.5 text-xs text-muted">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold text-heading">
                      <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      {product.disclosure_document_title}
                    </p>
                    <p className="leading-relaxed">{product.disclosure_document_text}</p>
                  </div>
                  <Button className="w-full" asChild>
                    <Link href="/dashboard/investments">Apply via Client Portal</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </PublicShell>
  );
}
