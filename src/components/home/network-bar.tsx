"use client";

import { useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";

export function NetworkBar({
  bep20Contract,
  bep20Confirmations,
}: {
  bep20Contract: string;
  bep20Confirmations: number;
}) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    void navigator.clipboard.writeText(bep20Contract);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fintech-card w-full max-w-full overflow-hidden rounded-2xl p-3 sm:p-3.5">
      <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0d2b14] px-3 py-1 text-xs font-semibold text-[#d5fa69] dark:bg-[#b8f22c] dark:text-[#091a07]">
            <ShieldCheck className="h-3.5 w-3.5" />
            USDT BEP-20 (BSC)
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] dark:text-[#b8f22c]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#22c55e] dark:bg-[#b8f22c]" />
            {bep20Confirmations} confirmations
          </span>
        </div>

        <div className="flex w-full min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-xl border border-hairline bg-subtle px-3 py-1.5">
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Contract
          </span>
          <span className="min-w-0 flex-1 truncate font-mono-tabular text-xs font-medium text-heading">
            {bep20Contract}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#0d2b14] px-2.5 py-1 text-[11px] font-semibold text-[#e2fb8a] transition-colors hover:bg-[#143d1d] dark:bg-[#b8f22c] dark:text-[#091a07] dark:hover:bg-[#c8fa4e]"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
