"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function NetworkBar({
  bep20Contract,
  trc20Contract,
  bep20Confirmations,
  trc20Confirmations,
}: {
  bep20Contract: string;
  trc20Contract: string;
  bep20Confirmations: number;
  trc20Confirmations: number;
}) {
  const [net, setNet] = useState<"BEP20" | "TRC20">("BEP20");
  const [copied, setCopied] = useState(false);

  const contract = net === "BEP20" ? bep20Contract : trc20Contract;
  const confs = net === "BEP20" ? bep20Confirmations : trc20Confirmations;

  function handleCopy() {
    void navigator.clipboard.writeText(contract);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="meme-card w-full max-w-full overflow-hidden bg-white p-3 sm:p-4 dark:bg-[#0d1024]">
      <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setNet("BEP20")}
            className={`cursor-pointer rounded-full border-2 border-[#0a0a14] px-3 py-1 text-xs font-extrabold transition-all ${
              net === "BEP20"
                ? "bg-yellow-300 text-[#0a0a14] shadow-[2px_2px_0_0_#0a0a14]"
                : "bg-subtle text-heading hover:bg-yellow-100 hover:text-[#0a0a14]"
            }`}
          >
            🟡 BEP20
          </button>
          <button
            type="button"
            onClick={() => setNet("TRC20")}
            className={`cursor-pointer rounded-full border-2 border-[#0a0a14] px-3 py-1 text-xs font-extrabold transition-all ${
              net === "TRC20"
                ? "bg-rose-400 text-white shadow-[2px_2px_0_0_#0a0a14]"
                : "bg-subtle text-heading hover:bg-rose-100 hover:text-[#0a0a14]"
            }`}
          >
            🔴 TRC20
          </button>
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
