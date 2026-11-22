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
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border p-1 transition-colors ${
          inverted
            ? "border-[#b8f22c]/30 bg-[#121f0c]"
            : "border-hairline bg-surface shadow-2xs dark:bg-[#13200c]"
        }`}
      >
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
          className={`font-display text-base font-bold leading-none tracking-tight sm:text-lg ${
            inverted ? "text-[#f2f8ea]" : "text-heading"
          }`}
        >
          Royalty
          <span
            className={`ml-0.5 ${
              inverted ? "text-[#b8f22c]" : "text-[#166534] dark:text-[#b8f22c]"
            }`}
          >
            7
          </span>
        </span>
        <span
          className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${
            inverted ? "text-[#9cb48e]" : "text-muted"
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
