"use client";

import { useState } from "react";
import { CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHero } from "@/components/layout/page-hero";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export default function ContactPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("general");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, topic, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to submit inquiry.");
      } else {
        setSubmitted(true);
        setFullName("");
        setEmail("");
        setMessage("");
      }
    } catch {
      setError("Network error while submitting inquiry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <PageHero
        sticker="Client Support"
        title="Contact"
        highlight="Royalty 7"
        subtitle="Questions regarding BEP-20 deposits, structured investment plans, or account governance? Reach our client operations team directly."
      />
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-4">
            <Card className="fintech-card-hover">
              <CardHeader>
                <div className="mb-1 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <Mail className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm">Client Operations</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm text-body">
                <p className="font-mono-tabular">support@royalty7.online</p>
                <p className="font-mono-tabular">info@royalty7.online</p>
              </CardContent>
            </Card>
            <Card className="fintech-card-hover">
              <CardHeader>
                <div className="mb-1 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-subtle text-[#166534] dark:text-[#b8f22c]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm">Security Notice</CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-muted">
                Royalty 7 representatives will never request your account password, 2FA recovery
                codes, or private wallet keys.
              </CardContent>
            </Card>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Submit a Client Inquiry</CardTitle>
              <CardDescription>
                Complete the form below and our operations desk will respond promptly.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {submitted && (
                <Alert variant="verified" className="mb-4">
                  <AlertTitle className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Inquiry Logged
                  </AlertTitle>
                  <AlertDescription>
                    Thank you. Our team has received your inquiry.
                  </AlertDescription>
                </Alert>
              )}
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName">Full Name</Label>
                    <Input
                      id="fullName"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="topic">Department / Topic</Label>
                  <Select id="topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                    <option value="general">General Inquiry</option>
                    <option value="deposits_withdrawals">USDT Deposits &amp; Withdrawals</option>
                    <option value="institutional">Investment Plans &amp; Referrals</option>
                    <option value="security">Account &amp; Password Assistance</option>
                    <option value="compliance_kyc">Governance &amp; Policy Question</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="message">Message</Label>
                  <Textarea
                    id="message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Include relevant transaction or reference IDs (never share credentials)..."
                    minLength={15}
                    required
                  />
                </div>

                <Button type="submit" disabled={loading}>
                  {loading ? "Submitting..." : "Submit Inquiry"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
