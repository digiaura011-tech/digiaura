import type { Metadata } from "next";
import Link from "next/link";
import { getFeaturedOffer, getNewestProducts } from "@/lib/catalog-data";
import { SITE_NAME, SUPPORT_EMAIL } from "@/lib/site";
import { OfferSection } from "@/components/offer-section";
import { ProductCard } from "@/components/product-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Digital Assets & Ebooks`,
  description:
    "DG AURA sells practical digital assets and ebooks for creators and small teams: templates, workflows, courses and guides, delivered by email after payment is verified.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [offer, newest] = await Promise.all([getFeaturedOffer(), getNewestProducts(8)]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-10 sm:px-6 sm:py-14">
      <section className="grid gap-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:items-center">
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
            Digital products, ready to download
          </p>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-5xl">
            Practical digital assets and ebooks for creators and small teams.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-stone-600">
            {SITE_NAME} curates ready-to-use workflows, templates, courses and guides —
            focused resources you can put to work the same day. Pay by bank transfer, and
            we email your download link within 24 hours of order submission.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/digital-assets"
              className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
            >
              Browse Digital Assets
            </Link>
            <Link
              href="/ebooks"
              className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-900 transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
            >
              Browse Ebooks
            </Link>
          </div>
        </div>
        <dl className="grid gap-3 rounded-2xl bg-stone-50 p-5 text-sm sm:grid-cols-1">
          <div>
            <dt className="font-semibold text-stone-900">Simple manual payment</dt>
            <dd className="text-stone-600">Bank transfer with an exact-USD notice and your order number as reference.</dd>
          </div>
          <div>
            <dt className="font-semibold text-stone-900">Delivered by email</dt>
            <dd className="text-stone-600">Your download link arrives after an admin verifies your payment proof.</dd>
          </div>
          <div>
            <dt className="font-semibold text-stone-900">Human support</dt>
            <dd className="text-stone-600">
              <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-4">
                {SUPPORT_EMAIL}
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <OfferSection offer={offer} />

      <section aria-labelledby="newest-heading" className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="newest-heading" className="text-2xl font-bold tracking-tight text-stone-900">
            Newest products
          </h2>
          {newest.length > 0 ? (
            <p className="text-sm text-stone-500">Latest {newest.length} across both catalogs</p>
          ) : null}
        </div>

        {newest.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {newest.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
            <p className="text-base font-semibold text-stone-900">Products coming soon</p>
            <p className="mt-1 text-sm text-stone-600">
              New products are on the way — contact us at{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-medium text-stone-900 underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>{" "}
              if you are looking for something specific.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
