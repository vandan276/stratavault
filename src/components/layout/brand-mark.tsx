import { Crown } from "lucide-react";

export function BrandMark({ subtitle = "Wealth & Custody" }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-violet-700 shadow-sm ring-1 ring-amber-400/40">
        <Crown className="h-4.5 w-4.5 text-amber-300" />
      </div>
      <div className="flex flex-col">
        <span className="font-display text-sm font-bold tracking-wider text-heading">
          ROYALTY <span className="text-amber-600 dark:text-amber-400">7</span>
        </span>
        <span className="text-[10px] font-medium uppercase tracking-widest text-muted">
          {subtitle}
        </span>
      </div>
    </div>
  );
}
