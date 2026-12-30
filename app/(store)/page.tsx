import type { Metadata } from "next";
import Link from "next/link";
import { getFeaturedOffer, getNewestProducts } from "@/lib/catalog-data";
import { getHomeCatalog } from "@/lib/home-data";
import { SITE_NAME } from "@/lib/site";
import { OfferSection } from "@/components/offer-section";
import { HeroWall } from "@/components/home/hero-wall";
import { kindOf } from "@/components/home/kind";
import {
  Categories,
  DarkRow,
  Faq,
  HelpBand,
  HowItWorks,
  Newest,
  Row,
  SplitRow,
  TrustStrip,
  WhyUs,
} from "@/components/home/home-sections";
import { ArrowRightIcon, SearchIcon, SparklesIcon } from "@/components/ui/icons";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Digital Assets & Ebooks`,
  description:
    "DG AURA sells practical digital assets and ebooks for creators and small teams: templates, workflows, courses and guides, delivered by email after payment is verified.",
  alternates: { canonical: "/" },
};

const outlineButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/25 px-5 text-[15px] font-semibold whitespace-nowrap text-white transition-[background-color,border-color,color,box-shadow,transform] duration-150 hover:border-white/50 hover:bg-white/5 active:translate-y-px";

/** Home — a copy of the design template's Home, filled with published products only. */
export default async function HomePage() {
  const [offer, newest, catalog] = await Promise.all([getFeaturedOffer(), getNewestProducts(8), getHomeCatalog()]);
  const { products, collections } = catalog;

  // The featured Offer has its own band; keep it out of the category rows (FR-2.6).
  const rowProducts = products.filter((p) => !p.is_featured_offer);
  const workflows = rowProducts.filter((p) => kindOf(p) === "workflow");
  const ebooks = rowProducts.filter((p) => kindOf(p) === "ebook");
  const coursesTemplates = rowProducts.filter((p) => kindOf(p) === "course" || kindOf(p) === "template");
  const designAssets = rowProducts.filter((p) => kindOf(p) === "asset");

  return (
    <>
      <section
        aria-labelledby="hero-title"
        className="on-dark relative isolate -mt-16 overflow-hidden bg-ink-950 pt-16 text-white"
      >
        <div aria-hidden="true" className="absolute -top-40 -left-32 -z-10 size-[560px] rounded-full bg-aura-400/25 blur-[120px]" />
        <div aria-hidden="true" className="absolute top-20 right-[-10%] -z-10 size-[520px] rounded-full bg-violet-glow/25 blur-[130px]" />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
        />

        <div className="container-page grid grid-cols-[minmax(0,1fr)] items-center gap-10 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-12">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm text-white/80">
              <SparklesIcon size={16} className="text-aura-400" />
              Workflows · Ebooks · Courses · Templates
            </p>
            <h1
              id="hero-title"
              className="mt-6 font-display text-[40px] leading-[1.08] font-extrabold text-white sm:text-[56px]"
            >
              Practical digital products,{" "}
              <span className="bg-gradient-to-r from-aura-400 to-[#A99FF7] bg-clip-text text-transparent">
                ready to download.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70">
              Tools and guides for small teams and solo founders — without the fluff. Pay by bank transfer and get your
              personal download link by email within 24 hours.
            </p>

            <form
              role="search"
              action="/search"
              method="get"
              className="mt-9 flex max-w-xl gap-2 rounded-xl border border-white/15 bg-white/[0.06] p-1.5 backdrop-blur-sm focus-within:border-aura-400/60"
            >
              <label htmlFor="hero-search" className="sr-only">
                Search products
              </label>
              <div className="relative flex-1">
                <SearchIcon
                  size={20}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-white/50"
                />
                <input
                  id="hero-search"
                  type="search"
                  name="q"
                  maxLength={100}
                  placeholder="Search workflows, ebooks, templates…"
                  className="h-12 w-full bg-transparent pr-3 pl-11 text-white placeholder:text-white/45 focus:outline-none focus-visible:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-12 rounded-lg bg-white px-5 font-semibold text-ink-950 transition-colors hover:bg-aura-50"
              >
                Search
              </button>
            </form>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/digital-assets" className={outlineButton}>
                Browse Digital Assets <ArrowRightIcon size={16} />
              </Link>
              <Link href="/ebooks" className={outlineButton}>
                Browse Ebooks <ArrowRightIcon size={16} />
              </Link>
            </div>
          </div>

          <HeroWall products={products} />
        </div>
      </section>

      <TrustStrip />

      <Categories collections={collections} products={products} />
      <Newest products={newest} />
      <DarkRow
        id="workflows-title"
        eyebrow="Automate the busywork"
        title="AI workflows"
        intro="Ready-made workflows with setup notes — plug them into your day and save hours every week."
        href="/digital-assets?subcategory=ai-workflows"
        products={workflows}
      />
      <Row
        id="ebooks-title"
        eyebrow="Learn something useful"
        title="Ebooks & guides"
        intro="Focused, practical reads you can finish in an evening."
        href="/ebooks"
        products={ebooks}
        cols={4}
        className="bg-[linear-gradient(180deg,#F7F1E6,transparent)]"
      />
      <SplitRow
        id="courses-title"
        eyebrow="Go deeper"
        title="Courses & templates"
        intro="Structured courses and editable templates — one download, no platform to log into."
        href="/digital-assets"
        products={coursesTemplates}
        className="border-y border-line bg-white"
      />
      <Row
        id="design-title"
        eyebrow="Make it look good"
        title="Design assets"
        intro="Mockups, icons, fonts and textures — ready to drop into your next project."
        href="/digital-assets"
        products={designAssets}
      />
      <OfferSection offer={offer} />

      <HowItWorks />
      <WhyUs />
      <Faq />
      <HelpBand />
    </>
  );
}
