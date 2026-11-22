"use client";

import { useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Bep20AutoDepositPanel } from "@/components/deposit/Bep20AutoDepositPanel";
import { Bep20DepositHistoryCard } from "@/components/deposit/Bep20DepositHistoryCard";

export default function DepositPage() {
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">
            Deposit USDT (BEP-20)
          </h1>
          <p className="text-sm text-muted">
            Generate a unique BNB Smart Chain (BEP-20) address, scan the QR code or copy the address, and your Main E-Wallet credits automatically after 15 confirmations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" asChild>
            <Link href="/dashboard/deposit-history">
              <History className="h-4 w-4" /> Full Deposit History
            </Link>
          </Button>
        </div>
      </div>

      <Bep20AutoDepositPanel
        onDepositPaid={() => setHistoryRefreshKey((k) => k + 1)}
      />

      <Bep20DepositHistoryCard key={historyRefreshKey} />
    </div>
  );
}
