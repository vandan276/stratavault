"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function NetworkBar({
  bep20Contract,
  bep20Confirmations,
}: {
  bep20Contract: string;
  bep20Confirmations: number;
}) {
  const [copied, setCopied] = useState(false);

  const contract = bep20Contract;
  const confs = bep20Confirmations;

  function handleCopy() {
    void navigator.clipboard.writeText(contract);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="meme-card w-full max-w-full overflow-hidden bg-white p-3 sm:p-4 dark:bg-[#0d1024]">
      <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border-2 border-[#0a0a14] bg-yellow-300 px-3 py-1 text-xs font-extrabold text-[#0a0a14] shadow-[2px_2px_0_0_#0a0a14]">
            🟡 USDT BEP20 (BSC)
          </span>
          <span className="ml-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            {confs} blocks
          </span>
        </div>

        <div className="flex w-full min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-full border-2 border-hairline bg-subtle px-3 py-1.5">
          <span className="shrink-0 text-[11px] font-extrabold uppercase text-muted">
            USDT:
          </span>
          <span className="min-w-0 flex-1 truncate font-mono-tabular text-[11px] font-bold text-heading sm:text-xs">
            {contract}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border-2 border-[#0a0a14] bg-yellow-300 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0a0a14] hover:bg-yellow-200"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
