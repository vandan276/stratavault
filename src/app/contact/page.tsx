"use client";

import { useState } from "react";
import { CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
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
      <section className="royal-hero-canvas border-b border-amber-400/20 text-white">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 space-y-2">
          <p className="font-royal text-xs font-bold uppercase tracking-widest text-amber-300">
            Help &amp; Support
          </p>
          <h1 className="font-display text-4xl font-extrabold text-white">
            Contact <span className="royalty-gold-text">Royalty 7</span>
          </h1>
          <p className="text-sm text-slate-200/90">
            Have a question about deposits, investment plans, or your account? Send us a message anytime.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">

        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-4">
            <Card className="fintech-card-hover">
              <CardHeader>
                <Mail className="mb-1 h-5 w-5 text-indigo-600 dark:text-amber-400" />
                <CardTitle className="text-sm">Member Support</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-body space-y-1.5">
                <p>support@royalty7.online</p>
                <p>info@royalty7.online</p>
              </CardContent>
            </Card>
            <Card className="fintech-card-hover">
              <CardHeader>
                <ShieldCheck className="mb-1 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <CardTitle className="text-sm">Stay Safe</CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-muted">
                Royalty 7 support will never ask for your password or private wallet keys.
              </CardContent>
            </Card>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Send Us a Message</CardTitle>
              <CardDescription>
                Fill out the form below and our team will get back to you promptly.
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
                  <Select
                    id="topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  >
                    <option value="general">General Question</option>
                    <option value="deposits_withdrawals">USDT Deposits &amp; Withdrawals</option>
                    <option value="institutional">Investment Plans &amp; Referrals</option>
                    <option value="security">Account &amp; Password Help</option>
                    <option value="compliance_kyc">Other / Policy Question</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="message">Message</Label>
                  <Textarea
                    id="message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Provide relevant reference IDs (never include credentials)..."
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
