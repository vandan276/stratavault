import Image from "next/image";

export function BrandMark({ subtitle = "Invest • Earn • Grow" }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/25 bg-white/95 p-1 shadow-sm ring-1 ring-amber-400/35 dark:border-amber-400/30 dark:bg-slate-900/95">
        <Image
          src="/royalty7-mark.png"
          alt="Royalty 7 Emblem"
          width={658}
          height={658}
          priority
          className="h-8 w-8 object-contain"
        />
      </div>
      <div className="flex flex-col leading-tight">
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

export function RoyaltyLogo({
  className = "h-24 w-auto",
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <>
      <Image
        src="/royalty7-logo.png"
        alt="Royalty 7 — Invest • Earn • Grow"
        width={1006}
        height={759}
        priority={priority}
        className={`block dark:hidden object-contain ${className}`}
      />
      <Image
        src="/royalty7-logo-light.png"
        alt="Royalty 7 — Invest • Earn • Grow"
        width={1006}
        height={759}
        priority={priority}
        className={`hidden dark:block object-contain ${className}`}
      />
    </>
  );
}
