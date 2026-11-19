export function PageHero({
  sticker,
  stickerBg = "bg-yellow-300",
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
    <section className="meme-hero overflow-hidden border-b-2 border-[#0a0a14] dark:border-amber-400/60">
      <div className="meme-dots">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8 lg:py-16">
          <div className="max-w-3xl space-y-5">
            <span className={`meme-sticker ${stickerBg} text-[#0a0a14]`}>{sticker}</span>
            <h1 className="font-display text-4xl font-extrabold leading-[1.02] tracking-tight text-heading sm:text-5xl lg:text-6xl">
              {title}{" "}
              {highlight && <span className="meme-gradient-text">{highlight}</span>}
            </h1>
            <p className="max-w-2xl text-lg font-medium leading-relaxed text-body">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </section>
  );
}
