import type { ReactNode } from "react";

/**
 * Dark page hero shared by Contact, the legal pages and About (UI redesign,
 * docs/ui-redesign.md): soft teal + violet glows over a faint dot grid, a
 * pill eyebrow, the page title and an intro line. Presentation only.
 */
export function HeroBackdrop({ variant = "page" }: { variant?: "page" | "about" }) {
  const about = variant === "about";
  return (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-40 -left-32 -z-10 rounded-full bg-aura-400/20 blur-[120px] ${about ? "size-[520px]" : "size-[480px]"}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -z-10 rounded-full bg-violet-glow/25 ${
          about ? "top-10 right-[-10%] size-[480px] blur-[130px]" : "top-0 right-[-8%] size-[440px] blur-[120px]"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:28px_28px] ${
          about ? "[mask-image:linear-gradient(to_bottom,black,transparent_85%)]" : "[mask-image:linear-gradient(to_bottom,black,transparent_90%)]"
        }`}
      />
    </>
  );
}

export function HeroPill({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm text-white/80">
      {children}
    </p>
  );
}

type PageHeroProps = {
  eyebrow: string;
  title: ReactNode;
  intro?: ReactNode;
  titleId?: string;
  children?: ReactNode;
};

export function PageHero({ eyebrow, title, intro, titleId = "page-title", children }: PageHeroProps) {
  return (
    <section
      aria-labelledby={titleId}
      className="on-dark relative isolate -mt-16 overflow-hidden bg-ink-950 pt-16 text-white"
    >
      <HeroBackdrop />
      <div className="container-page py-14 sm:py-20">
        <HeroPill>
          <span className="size-1.5 rounded-full bg-aura-400" aria-hidden="true" /> {eyebrow}
        </HeroPill>
        <h1
          id={titleId}
          className="mt-5 max-w-3xl text-[38px] leading-[1.08] font-extrabold tracking-tight text-white sm:text-[52px]"
        >
          {title}
        </h1>
        {intro ? <div className="mt-4 max-w-2xl text-lg leading-relaxed text-white/70">{intro}</div> : null}
        {children}
      </div>
    </section>
  );
}
