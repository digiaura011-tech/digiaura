import Link from "next/link";
import { formatUsd } from "@/lib/site";
import type { CardProduct } from "@/lib/catalog-data";
import { ProductCover } from "@/components/product-cover";

type ProductCardProps = {
  product: CardProduct;
  priority?: boolean;
};

/**
 * Catalog card (specs.md FR-1.1, AC-7): one cover image, title, short tagline,
 * USD price and struck-through compare-at price when set. Links to the product
 * detail page for both roots.
 */
export function ProductCard({ product, priority = false }: ProductCardProps) {
  const hasCompareAt =
    product.compare_at_price_usd !== null &&
    product.compare_at_price_usd > product.price_usd;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      <Link
        href={`/product/${product.slug}`}
        className="flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
      >
        <ProductCover
          path={product.cover_image_path}
          title={product.title}
          priority={priority}
          className="aspect-[4/3]"
        />
        <div className="flex flex-1 flex-col gap-2 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-amber-700">
            {product.root_category_name} · {product.subcategory_name}
          </p>
          <h3 className="text-lg font-semibold leading-snug text-stone-900 group-hover:underline">
            {product.title}
          </h3>
          {product.tagline ? (
            <p className="line-clamp-3 text-sm leading-relaxed text-stone-600">
              {product.tagline}
            </p>
          ) : null}
          <div className="mt-auto flex items-baseline gap-2 pt-3">
            <span className="text-lg font-semibold text-stone-900">
              {formatUsd(product.price_usd)}
            </span>
            {hasCompareAt && product.compare_at_price_usd !== null ? (
              <span className="text-sm text-stone-500 line-through">
                {formatUsd(product.compare_at_price_usd)}
                <span className="sr-only"> original price</span>
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </article>
  );
}
