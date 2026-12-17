import Link from "next/link";
import { formatUsd } from "@/lib/site";
import type { CatalogProduct } from "@/lib/catalog-data";
import { Markdown } from "@/lib/markdown";
import { ProductCover } from "@/components/product-cover";

type OfferSectionProps = {
  offer: CatalogProduct | null;
};

/**
 * Home featured Offer section (specs.md FR-2). Displays the single published
 * featured product (or its empty state) — never a listing page.
 */
export function OfferSection({ offer }: OfferSectionProps) {
  if (!offer) {
    return (
      <section aria-labelledby="offer-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="offer-heading" className="text-2xl font-bold tracking-tight text-stone-900">
            Featured Offer
          </h2>
        </div>
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <p className="text-lg font-semibold text-stone-900">A new offer is coming soon</p>
          <p className="mt-1 text-sm text-stone-600">
            In the meantime, browse the full catalog:
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              href="/digital-assets"
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700"
            >
              Digital Assets
            </Link>
            <Link
              href="/ebooks"
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-50"
            >
              Ebooks
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const hasCompareAt =
    offer.compare_at_price_usd !== null &&
    offer.compare_at_price_usd > offer.price_usd;

  return (
    <section aria-labelledby="offer-heading" className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="offer-heading" className="text-2xl font-bold tracking-tight text-stone-900">
          Featured Offer
        </h2>
        <p className="text-sm font-medium text-amber-700">Limited-time bundle</p>
      </div>

      <div className="grid overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm md:grid-cols-2">
        <Link href={`/product/${offer.slug}`} className="block">
          <ProductCover
            path={offer.cover_image_path}
            title={offer.title}
            priority
            sizes="(min-width: 768px) 50vw, 100vw"
            className="h-full min-h-56 aspect-[4/3] md:aspect-auto"
          />
        </Link>

        <div className="flex flex-col gap-4 p-6 sm:p-8">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
              {offer.root_category_name} · {offer.subcategory_name}
            </p>
            <h3 className="text-2xl font-bold leading-tight tracking-tight text-stone-900 sm:text-3xl">
              <Link href={`/product/${offer.slug}`} className="hover:underline">
                {offer.title}
              </Link>
            </h3>
            {offer.tagline ? (
              <p className="text-base font-medium text-stone-700">{offer.tagline}</p>
            ) : null}
          </div>

          {offer.description ? (
            <Markdown content={offer.description} className="text-sm text-stone-600" />
          ) : null}

          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            <span className="text-3xl font-bold tracking-tight text-stone-900">
              {formatUsd(offer.price_usd)}
            </span>
            {hasCompareAt && offer.compare_at_price_usd !== null ? (
              <span className="text-lg text-stone-500 line-through">
                {formatUsd(offer.compare_at_price_usd)}
                <span className="sr-only"> original price</span>
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/checkout/${offer.slug}`}
              className="inline-flex rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
            >
              Buy Now
            </Link>
            <Link
              href={`/product/${offer.slug}`}
              className="text-sm font-semibold text-stone-700 underline underline-offset-4 hover:text-stone-900"
            >
              View details
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
