import Image from "next/image";

export function BrandMark({
  subtitle = "Capital & Digital Assets",
  inverted = false,
}: {
  subtitle?: string;
  inverted?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Image
        src="/royalty7-mark.png"
        alt="Royalty 7 crest"
        width={658}
        height={658}
        priority
        className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_4px_12px_rgba(47,76,240,0.25)]"
      />
      <div className="flex flex-col leading-none">
        <span
          className={`font-display text-[17px] font-semibold tracking-[-0.03em] ${
            inverted ? "text-snow" : "text-heading"
          }`}
        >
          Royalty
          <span className="ml-1 font-serif-display text-[20px] italic text-royal dark:text-gold">
            7
          </span>
        </span>
        <span
          className={`mt-0.5 font-mono-tabular text-[9.5px] font-medium uppercase tracking-[0.18em] ${
            inverted ? "text-slate" : "text-muted"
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
