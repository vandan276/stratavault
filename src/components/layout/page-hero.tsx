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
    <section className="corp-hero-canvas overflow-hidden border-b border-hairline">
      <div className="corp-grid-bg">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <span className="corp-pill">{sticker}</span>
            <h1 className="font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-heading sm:text-5xl lg:text-[3.25rem]">
              {title}{" "}
              {highlight && <span className="corp-accent-text">{highlight}</span>}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-body sm:text-lg">
              {subtitle}
            </p>
          </div>
          {children}
        </div>
      </div>
    </section>
  );
}
