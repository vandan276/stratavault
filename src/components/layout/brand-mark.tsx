import Image from "next/image";

export function BrandMark({
  subtitle = "Invest • Earn • Grow",
  inverted = false,
}: {
  subtitle?: string;
  inverted?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-gradient-to-br from-slate-900 to-indigo-950 p-1 shadow-md shadow-indigo-950/20 ring-1 ring-indigo-500/30">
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
        <span
          className={`font-display text-lg font-extrabold leading-none tracking-tight ${
            inverted ? "text-white" : "text-heading"
          }`}
        >
          Royalty<span className="ml-1 meme-gradient-text">7</span>
        </span>
        <span
          className={`mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] ${
            inverted ? "text-slate-300" : "text-muted"
          }`}
        >
          {subtitle}
        </span>
      </div>
    </div>
  );
}

export function RoyaltyLogo({
  className = "h-24 w-auto",
  priority = false,
  forceLight = false,
}: {
  className?: string;
  priority?: boolean;
  forceLight?: boolean;
}) {
  if (forceLight) {
    return (
      <Image
        src="/royalty7-logo-light.png"
        alt="Royalty 7 — Invest • Earn • Grow"
        width={1006}
        height={759}
        priority={priority}
        className={`object-contain ${className}`}
      />
    );
  }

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
