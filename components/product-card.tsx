import Link from "next/link";
import type { CardProduct } from "@/lib/catalog-data";
import { ProductCover } from "@/components/product-cover";
import { PriceTag } from "@/components/price-tag";

type ProductCardProps = {
  product: CardProduct;
  priority?: boolean;
  /** h2 on listing pages (no section heading above the grid), h3 elsewhere. */
  headingLevel?: 2 | 3;
};

/**
 * Catalog card (specs.md FR-1.1, AC-7): one cover image, title, short tagline,
 * USD price and struck-through compare-at price when set. Links to the product
 * detail page for both roots. The whole card is clickable through the title
 * link (stretched with ::after), as in the template design.
 */
export function ProductCard({ product, priority = false, headingLevel = 3 }: ProductCardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[14px] border border-line bg-white shadow-card transition-[box-shadow,transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_8px_24px_-6px_rgb(18_23_38/0.14),0_2px_6px_rgb(18_23_38/0.06)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-aura-600 has-[:focus-visible]:ring-offset-2 motion-reduce:hover:translate-y-0">
      <div className="relative overflow-hidden">
        <ProductCover
          path={product.cover_image_path}
          title={product.title}
          priority={priority}
          subcategorySlug={product.subcategory_slug}
          subcategoryName={product.subcategory_name}
          rootSlug={product.root_category_slug}
          sizes="(min-width: 1280px) 384px, (min-width: 1024px) 30vw, (min-width: 640px) 46vw, 92vw"
          className="aspect-[4/3] transition-transform duration-300 group-hover:scale-[1.015] motion-reduce:group-hover:scale-100"
        />
        {product.is_featured_offer ? (
          <span className="absolute top-3 right-3 rounded-full bg-[#fbbf24] px-2.5 py-1 text-xs font-bold text-ink-950 shadow-card">
            Special offer
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
          {product.root_category_name} · {product.subcategory_name}
        </p>
        <Heading className="mt-2 font-sans text-[17px] leading-snug font-semibold text-ink-950">
          <Link
            href={`/product/${product.slug}`}
            className="after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none group-has-[:focus-visible]:underline"
          >
            {product.title}
          </Link>
        </Heading>
        {product.tagline ? (
          <p className="mt-1.5 line-clamp-2 text-[15px] text-ink-500">{product.tagline}</p>
        ) : null}
        <div className="mt-auto pt-4">
          <PriceTag price={product.price_usd} compareAt={product.compare_at_price_usd} />
        </div>
      </div>
    </article>
  );
}
