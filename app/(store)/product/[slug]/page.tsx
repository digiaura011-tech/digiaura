import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug } from "@/lib/catalog-data";
import { Markdown } from "@/lib/markdown";
import { publicStorageUrl } from "@/lib/storage";
import { ROOTS, SITE_NAME, formatUsd } from "@/lib/site";
import { ProductCover } from "@/components/product-cover";

export const dynamic = "force-dynamic";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
};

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

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const root = ROOTS[product.root_category_slug];
  const hasCompareAt =
    product.compare_at_price_usd !== null &&
    product.compare_at_price_usd > product.price_usd;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-stone-500">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/" className="hover:text-stone-900 hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={root.path} className="hover:text-stone-900 hover:underline">
              {product.root_category_name}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-stone-700">
            {product.title}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
        <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
          <ProductCover
            path={product.cover_image_path}
            title={product.title}
            priority
            sizes="(min-width: 1024px) 55vw, 100vw"
            className="aspect-[4/3]"
          />
        </div>

        <div className="flex flex-col gap-5">
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
              {product.root_category_name} · {product.subcategory_name}
            </p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-4xl">
              {product.title}
            </h1>
            {product.tagline ? (
              <p className="text-lg leading-relaxed text-stone-600">{product.tagline}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-bold tracking-tight text-stone-900">
              {formatUsd(product.price_usd)}
            </span>
            {hasCompareAt && product.compare_at_price_usd !== null ? (
              <span className="text-xl text-stone-500 line-through">
                {formatUsd(product.compare_at_price_usd)}
                <span className="sr-only"> original price</span>
              </span>
            ) : null}
            <span className="text-sm text-stone-500">USD</span>
          </div>

          <div className="space-y-2">
            <Link
              href={`/checkout/${product.slug}`}
              className="inline-flex w-full items-center justify-center rounded-xl bg-stone-900 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2 sm:w-auto"
            >
              Buy Now
            </Link>
            <p className="text-xs leading-relaxed text-stone-500">
              Manual bank transfer · download link emailed within 24 hours of order submission
              after payment verification.
            </p>
          </div>

          <dl className="grid gap-2 rounded-2xl border border-stone-200 bg-white p-5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-stone-500">Main category</dt>
              <dd className="font-medium text-stone-900">{product.root_category_name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-stone-500">Subcategory</dt>
              <dd className="font-medium text-stone-900">{product.subcategory_name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-stone-500">Delivery</dt>
              <dd className="font-medium text-stone-900">Downloadable file</dd>
            </div>
          </dl>
        </div>
      </div>

      {product.description ? (
        <section aria-labelledby="description-heading" className="mt-12 max-w-3xl space-y-4">
          <h2 id="description-heading" className="text-2xl font-bold tracking-tight text-stone-900">
            About this product
          </h2>
          <Markdown content={product.description} className="text-base text-stone-700" />
        </section>
      ) : null}
    </div>
  );
}
