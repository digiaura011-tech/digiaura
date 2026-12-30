import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug } from "@/lib/catalog-data";
import { getRelatedProducts } from "@/lib/search-data";
import { Markdown } from "@/lib/markdown";
import { splitProductDescription, type IncludedItem } from "@/lib/product-sections";
import { publicStorageUrl } from "@/lib/storage";
import { ROOTS, SITE_NAME, SUPPORT_EMAIL, formatUsd } from "@/lib/site";
import { tplButton, tplShadowLift } from "@/components/catalog/template-styles";
import { FaqAccordion, faqItems } from "@/components/faq";
import { PriceTag } from "@/components/price-tag";
import { ProductCard } from "@/components/product-card";
import { ProductCover } from "@/components/product-cover";
import { productKind } from "@/components/product-kind";
import {
  ArrowRightIcon,
  ClockIcon,
  DownloadIcon,
  FileArchiveIcon,
  FileIcon,
  FileSheetIcon,
  FileTextIcon,
  LayersIcon,
  MailIcon,
  PackageIcon,
  ShieldCheckIcon,
} from "@/components/ui/icons";

export const dynamic = "force-dynamic";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
};

/** FAQ answers shown on every product page (components/faq.tsx). */
const PRODUCT_FAQ_IDS = ["how-pay", "when-files", "refund", "link-expire"];

/** Every product is delivered as a downloadable file (specs.md FR-9). */
const DELIVERY_FORMAT = "Downloadable file";

function plainTextExcerpt(markdown: string | null, maxLength = 160): string {
  if (!markdown) return "";
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\-\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > maxLength ? `${plain.slice(0, maxLength - 1).trimEnd()}…` : plain;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return { title: "Product not found", robots: { index: false, follow: false } };
  }

  const description =
    product.tagline?.trim() || plainTextExcerpt(product.description) || undefined;
  const canonical = `/product/${product.slug}`;
  const coverUrl = product.cover_image_path
    ? publicStorageUrl("product-images", product.cover_image_path)
    : undefined;

  return {
    title: product.title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url: canonical,
      title: `${product.title} | ${SITE_NAME}`,
      description,
      images: coverUrl ? [{ url: coverUrl, alt: `${product.title} cover` }] : undefined,
    },
    twitter: {
      card: coverUrl ? "summary_large_image" : "summary",
      title: `${product.title} | ${SITE_NAME}`,
      description,
      images: coverUrl ? [coverUrl] : undefined,
    },
  };
}

/** Picks a file icon from the item text (template describeFile). */
function fileIcon(item: IncludedItem) {
  const text = `${item.name} ${item.format ?? ""}`.toLowerCase();
  if (/csv|calendar|spreadsheet/.test(text)) return FileSheetIcon;
  if (/pdf|epub|guide|ebook|notes|sheet|checklist|course|workbook/.test(text)) return FileTextIcon;
  if (/zip|pack|files|bundle/.test(text)) return FileArchiveIcon;
  return FileIcon;
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const root = ROOTS[product.root_category_slug];
  const kind = productKind(product.subcategory_slug, product.root_category_slug);
  const KindIcon = kind.Icon;
  const subcategoryHref = `${root.path}?subcategory=${product.subcategory_slug}`;
  const { body, included } = splitProductDescription(product.description);
  const related = await getRelatedProducts(product, 3);
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Question about ${product.title}`)}`;
  const hasCompareAt =
    product.compare_at_price_usd !== null && product.compare_at_price_usd > product.price_usd;

  // Quick facts: every value comes from the product record or the site's delivery rules.
  const facts = [
    { Icon: KindIcon, label: "Type", value: kind.label },
    included.length > 0
      ? { Icon: LayersIcon, label: "Includes", value: `${included.length} ${included.length === 1 ? "item" : "items"}` }
      : { Icon: LayersIcon, label: "Category", value: product.subcategory_name },
    { Icon: PackageIcon, label: "Format", value: DELIVERY_FORMAT },
    { Icon: ClockIcon, label: "Delivery", value: "Within 24 hours" },
  ];

  return (
    <>
      {/* Top band, tinted in the product type's colour */}
      <div className="relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 -z-10 h-[620px]"
          style={{ background: `linear-gradient(180deg, ${kind.bg} 0%, ${kind.bg}99 45%, transparent 100%)` }}
        />
        <div
          aria-hidden="true"
          className="absolute -top-40 right-[-10%] -z-10 size-[520px] rounded-full opacity-40 blur-[110px]"
          style={{ backgroundColor: kind.accent }}
        />

        <div className="container-page pt-8 pb-14 sm:pt-10 lg:pb-20">
          <nav aria-label="Breadcrumb" className="mb-7 text-sm text-ink-700">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link href="/" className="hover:text-ink-950">
                  Home
                </Link>
              </li>
              <li aria-hidden="true" className="text-ink-500">
                /
              </li>
              <li>
                <Link href={root.path} className="hover:text-ink-950">
                  {product.root_category_name}
                </Link>
              </li>
              <li aria-hidden="true" className="text-ink-500">
                /
              </li>
              <li>
                <Link href={subcategoryHref} className="hover:text-ink-950">
                  {product.subcategory_name}
                </Link>
              </li>
            </ol>
          </nav>

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-6">
            {/* Media */}
            <figure
              className={`relative min-w-0 overflow-hidden rounded-[28px] bg-white ${tplShadowLift} ring-1 ring-ink-950/5 lg:col-start-1 lg:row-start-1 lg:self-start`}
            >
              <ProductCover
                path={product.cover_image_path}
                title={product.title}
                priority
                subcategorySlug={product.subcategory_slug}
                subcategoryName={product.subcategory_name}
                rootSlug={product.root_category_slug}
                sizes="(min-width: 1280px) 700px, (min-width: 1024px) 55vw, 100vw"
                className="aspect-[4/3]"
              />
              <figcaption
                className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold shadow-card"
                style={{ color: kind.ink }}
              >
                <KindIcon size={14} aria-hidden="true" />
                {kind.label}
              </figcaption>
              {product.is_featured_offer ? (
                <span className="absolute top-4 right-4 rounded-full bg-[#fbbf24] px-3 py-1.5 text-xs font-bold text-ink-950 shadow-card">
                  Special offer
                </span>
              ) : null}
            </figure>

            {/* Purchase card */}
            <aside
              aria-label="Purchase"
              className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
            >
              <div className={`rounded-[28px] border border-white bg-white p-6 ${tplShadowLift} ring-1 ring-ink-950/5 sm:p-8`}>
                <Link
                  href={subcategoryHref}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                  style={{ backgroundColor: kind.bg, color: kind.ink }}
                >
                  {product.root_category_name} · {product.subcategory_name}
                </Link>
                <h1 className="mt-4 text-[30px] leading-[1.12] font-extrabold tracking-tight text-ink-950 sm:text-[36px]">
                  {product.title}
                </h1>
                {product.tagline ? (
                  <p className="mt-3 text-[17px] leading-relaxed text-ink-500">{product.tagline}</p>
                ) : null}

                <div className="mt-6 rounded-2xl bg-paper p-5 ring-1 ring-line">
                  <PriceTag price={product.price_usd} compareAt={product.compare_at_price_usd} size="lg" />
                  <p className="mt-1.5 text-sm text-ink-500">USD · one-time purchase · one product per order</p>
                  <Link
                    href={`/checkout/${product.slug}`}
                    className={tplButton("primary", "lg", "group mt-5 w-full")}
                  >
                    Buy Now
                    <ArrowRightIcon size={20} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
                  </Link>
                  <a
                    href={mailto}
                    className="mt-3 flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold text-ink-700 hover:text-aura-700"
                  >
                    <MailIcon size={16} aria-hidden="true" /> Have a question? Email us
                  </a>
                </div>

                <h2 className="mt-7 font-sans text-sm font-bold tracking-wide text-ink-500 uppercase">How buying works</h2>
                <ol className="mt-4">
                  {[
                    ["Buy now", "You get an order reference straight away."],
                    ["Pay by bank transfer", "The bank details are shown at checkout."],
                    ["Get your download link", "Emailed after your payment is checked, within 24 hours."],
                  ].map(([stepTitle, stepText], index, all) => (
                    <li key={stepTitle} className="relative flex gap-4 pb-5 last:pb-0">
                      {index < all.length - 1 ? (
                        <span aria-hidden="true" className="absolute top-8 bottom-0 left-[15px] w-px bg-line-strong" />
                      ) : null}
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-950 text-sm font-bold text-white">
                        {index + 1}
                      </span>
                      <span className="pt-1">
                        <span className="block font-semibold text-ink-950">{stepTitle}</span>
                        <span className="block text-[15px] text-ink-500">{stepText}</span>
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm text-ink-700">
                  <span className="inline-flex items-center gap-1.5">
                    <DownloadIcon size={16} aria-hidden="true" className="text-aura-600" /> Also in My account once approved
                  </span>
                  <Link
                    href="/refund-policy"
                    className="inline-flex items-center gap-1.5 font-medium text-aura-700 underline underline-offset-4"
                  >
                    <ShieldCheckIcon size={16} aria-hidden="true" /> Refund Policy
                  </Link>
                </div>
              </div>
            </aside>

            {/* Quick facts */}
            <dl className="grid grid-cols-2 gap-3 self-start sm:grid-cols-4 lg:col-start-1 lg:row-start-2">
              {facts.map(({ Icon, label, value }) => (
                <div key={label} className="rounded-2xl border border-line bg-white p-4 shadow-card">
                  <dt className="flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                    <Icon size={16} aria-hidden="true" style={{ color: kind.ink }} /> {label}
                  </dt>
                  <dd className="mt-1.5 text-[15px] leading-snug font-semibold text-ink-950">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="container-page grid gap-12 pb-20 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-x-12">
        <div className="min-w-0 space-y-12">
          {body.trim() ? (
            <section aria-labelledby="description-heading">
              <h2 id="description-heading" className="text-2xl font-bold text-ink-950">
                About this product
              </h2>
              <Markdown
                content={body}
                title={product.title}
                baseHeadingLevel={3}
                className="mt-4 text-[17px] leading-relaxed text-ink-700"
              />
            </section>
          ) : null}

          {included.length > 0 ? (
            <section aria-labelledby="included-heading">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 id="included-heading" className="text-2xl font-bold text-ink-950">
                  What&apos;s included
                </h2>
                <p className="inline-flex items-center gap-2 text-sm text-ink-500">
                  <FileArchiveIcon size={16} aria-hidden="true" /> Delivered as: {DELIVERY_FORMAT}
                </p>
              </div>
              <ul className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-card">
                {included.map((item, index) => {
                  const Icon = fileIcon(item);
                  return (
                    <li key={`${index}-${item.name}`} className="flex items-center gap-4 px-5 py-4">
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-xl"
                        style={{ backgroundColor: kind.bg, color: kind.ink }}
                      >
                        <Icon size={20} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 font-medium text-ink-950">{item.name}</span>
                      {item.format ? (
                        <span className="shrink-0 rounded-md bg-paper px-2 py-1 text-xs font-bold tracking-wide text-ink-700 uppercase ring-1 ring-line">
                          {item.format}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <section aria-labelledby="faq-heading" className="min-w-0 lg:pt-1">
          <h2 id="faq-heading" className="text-2xl font-bold text-ink-950">
            Good to know
          </h2>
          <div className="mt-5">
            <FaqAccordion items={faqItems(PRODUCT_FAQ_IDS)} />
          </div>
          <p className="mt-4 text-sm text-ink-500">
            Something else? Email{" "}
            <a href={mailto} className="font-medium text-aura-700 underline underline-offset-4">
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>

      {related.length > 0 ? (
        <section aria-labelledby="related-heading" className="border-t border-line bg-white py-16">
          <div className="container-page">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.14em] text-aura-600 uppercase">Keep browsing</p>
                <h2 id="related-heading" className="mt-2 text-2xl font-bold text-ink-950 sm:text-3xl">
                  You might also like
                </h2>
              </div>
              <Link
                href={root.path}
                className="inline-flex items-center gap-1.5 font-semibold text-aura-600 hover:text-aura-700"
              >
                All {root.name} <ArrowRightIcon size={16} aria-hidden="true" />
              </Link>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <li key={item.id}>
                  <ProductCard product={item} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Mobile buy bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3 shadow-[0_-4px_16px_rgb(18_23_38/0.06)] lg:hidden">
        <div className="container-page flex items-center gap-3 !px-2">
          <span className="w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-line" aria-hidden="true">
            <ProductCover
              path={product.cover_image_path}
              title={product.title}
              decorative
              compact
              subcategorySlug={product.subcategory_slug}
              subcategoryName={product.subcategory_name}
              rootSlug={product.root_category_slug}
              sizes="48px"
              className="aspect-[4/3]"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink-950">{product.title}</span>
            <span className="tabular block text-sm font-bold text-ink-950">
              {formatUsd(product.price_usd)}
              {hasCompareAt && product.compare_at_price_usd !== null ? (
                <span className="ml-2 font-normal text-ink-500 line-through">
                  <span className="sr-only">Original price </span>
                  {formatUsd(product.compare_at_price_usd)}
                </span>
              ) : null}
            </span>
          </span>
          <Link href={`/checkout/${product.slug}`} className={tplButton("primary", "md")}>
            Buy Now
          </Link>
        </div>
      </div>
      <div className="h-20 lg:hidden" aria-hidden="true" />
    </>
  );
}
