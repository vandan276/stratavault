export function PageHero({
  sticker,
  title,
  highlight,
  subtitle,
  children,
}: {
  sticker: string;
  stickerBg?: string;
  title: string;
  highlight?: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="corp-hero-canvas -mt-[76px] overflow-hidden border-b border-hairline">
      <div className="lux-aurora" aria-hidden="true">
        <span className="left-[10%] top-[-30%] h-[420px] w-[420px] bg-royal/40" />
        <span
          className="right-[6%] top-[-10%] h-[320px] w-[320px] bg-gold/30"
          style={{ animationDelay: "-8s" }}
        />
      </div>
      <div className="corp-grid-bg">
        <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 pt-36 pb-16 sm:px-6 md:flex-row md:items-end md:justify-between lg:px-8 lg:pt-44 lg:pb-24">
          <div className="max-w-3xl space-y-5">
            <span className="lux-rise lux-eyebrow">{sticker}</span>
            <h1
              className="lux-rise font-display text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.05em] text-heading sm:text-6xl lg:text-7xl"
              style={{ animationDelay: "80ms" }}
            >
              <span className="lux-headline">{title}</span>{" "}
              {highlight && <span className="corp-accent-text">{highlight}</span>}
            </h1>
            <p
              className="lux-rise max-w-2xl text-base leading-relaxed text-body sm:text-lg"
              style={{ animationDelay: "160ms" }}
            >
              {subtitle}
            </p>
          </div>
          {children && (
            <div className="lux-rise shrink-0" style={{ animationDelay: "240ms" }}>
              {children}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
