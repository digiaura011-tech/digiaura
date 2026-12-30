import Link from "next/link";
import type { ReactNode } from "react";
import type { CatalogProduct } from "@/lib/catalog-data";
import { Markdown } from "@/lib/markdown";
import { ProductCover } from "@/components/product-cover";
import { PriceTag } from "@/components/home/price-tag";
import { ArrowRightIcon, SparklesIcon } from "@/components/ui/icons";

type OfferSectionProps = {
  offer: CatalogProduct | null;
};

const buttonBase =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-[15px] font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:translate-y-px";
const primaryButton = `${buttonBase} bg-aura-600 text-white shadow-card hover:bg-aura-700`;
const secondaryButton = `${buttonBase} border border-line-strong bg-white text-ink-950 hover:border-ink-300 hover:bg-paper`;

/** The amber "Offers & bundles" band of the design template. */
function OfferBand({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="offer-heading" className="py-16 sm:py-24">
      <div className="container-page">
        <div className="relative isolate overflow-hidden rounded-[32px] bg-[#FFF6DF] p-6 ring-1 ring-amber-400/40 sm:p-10 lg:p-12">
          <div aria-hidden="true" className="absolute -top-24 -right-24 -z-10 size-80 rounded-full bg-amber-400/30 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-32 -left-20 -z-10 size-72 rounded-full bg-[#EE8A80]/20 blur-3xl" />
          <div className="grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold tracking-wide text-ink-950 uppercase">
                <SparklesIcon size={14} /> Offers &amp; bundles
              </p>
              <h2
                id="offer-heading"
                className="mt-4 font-display text-[32px] leading-[1.05] font-extrabold tracking-tight text-ink-950 sm:text-[44px]"
              >
                More for less
              </h2>
              <p className="mt-3 text-[17px] leading-relaxed text-[#5C4200]">
                Bundles combine several products in one download, at a lower price than buying them one by one.
              </p>
            </div>
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Home featured Offer (specs.md FR-2), shown in the design template's offers
 * band. Displays the single published featured product — title, description
 * (what's included), cover, compare-at price struck through, Buy Now — or the
 * FR-2.4 empty state. Never a listing page.
 */
export function OfferSection({ offer }: OfferSectionProps) {
  if (!offer) {
    return (
      <OfferBand>
        <div className="rounded-[22px] border border-dashed border-amber-400/60 bg-white/80 p-10 text-center">
          <p className="text-lg font-semibold text-ink-950">A new offer is coming soon</p>
          <p className="mt-1 text-sm text-ink-500">In the meantime, browse the full catalog:</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/digital-assets" className={primaryButton}>
              Digital Assets
            </Link>
            <Link href="/ebooks" className={secondaryButton}>
              Ebooks
            </Link>
          </div>
        </div>
      </OfferBand>
    );
  }

  return (
    <OfferBand>
      <article className="relative flex h-full flex-col overflow-hidden rounded-[14px] border border-line bg-white shadow-card sm:flex-row">
        <Link
          href={`/product/${offer.slug}`}
          aria-label={`${offer.title} — view details`}
          className="relative block shrink-0 overflow-hidden sm:w-[46%]"
        >
          <ProductCover
            path={offer.cover_image_path}
            title={offer.title}
            subcategorySlug={offer.subcategory_slug}
            subcategoryName={offer.subcategory_name}
            rootSlug={offer.root_category_slug}
            sizes="(min-width: 1024px) 320px, (min-width: 640px) 46vw, 92vw"
            className="aspect-[4/3] h-full w-full sm:aspect-auto sm:min-h-full"
          />
          <span className="absolute top-3 right-3 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-bold text-ink-950 shadow-card">
            Featured Offer
          </span>
        </Link>
        <div className="flex min-w-0 flex-1 flex-col p-5">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
            {offer.root_category_name} · {offer.subcategory_name}
          </p>
          <h3 className="mt-2 font-sans text-[17px] leading-snug font-semibold text-ink-950">
            <Link href={`/product/${offer.slug}`} className="hover:text-aura-700">
              {offer.title}
            </Link>
          </h3>
          {offer.tagline ? <p className="mt-1.5 text-[15px] text-ink-500">{offer.tagline}</p> : null}
          {offer.description ? (
            <Markdown
              content={offer.description}
              title={offer.title}
              baseHeadingLevel={4}
              className="mt-3 text-sm text-ink-500"
            />
          ) : null}
          <div className="mt-auto space-y-4 pt-4">
            <PriceTag price={offer.price_usd} compareAt={offer.compare_at_price_usd} />
            <div className="flex flex-wrap gap-3">
              <Link href={`/checkout/${offer.slug}`} className={primaryButton}>
                Buy Now <ArrowRightIcon size={16} />
              </Link>
              <Link href={`/product/${offer.slug}`} className={secondaryButton}>
                View details
              </Link>
            </div>
          </div>
        </div>
      </article>
    </OfferBand>
  );
}
