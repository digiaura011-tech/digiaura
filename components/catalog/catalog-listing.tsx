import Link from "next/link";
import { parseCatalogParams, type SearchParamsRecord } from "@/lib/catalog";
import { getListingData } from "@/lib/catalog-data";
import { ROOTS, SUPPORT_EMAIL, type RootSlug } from "@/lib/site";
import { FilterBar } from "@/components/catalog/filter-bar";
import { ProductCard } from "@/components/product-card";

type CatalogListingProps = {
  rootSlug: RootSlug;
  searchParams: SearchParamsRecord;
};

/**
 * Reusable catalog listing (specs.md FR-1, plan.md T2.2/T2.3). The root
 * category is the only difference between /digital-assets and /ebooks. All
 * filter state lives in the URL; the data comes from one products_public query.
 */
export async function CatalogListing({ rootSlug, searchParams }: CatalogListingProps) {
  const root = ROOTS[rootSlug];
  const filters = parseCatalogParams(searchParams);
  const { products, subcategories, activeSubcategory } = await getListingData(
    rootSlug,
    filters,
  );

  const filterKey = JSON.stringify({
    q: filters.q,
    subcategory: activeSubcategory ?? filters.subcategory ?? "",
    min: filters.min ?? "",
    max: filters.max ?? "",
    sort: filters.sort,
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <section className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          {root.eyebrow}
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          {root.name}
        </h1>
        <p className="text-base leading-relaxed text-stone-600">{root.description}</p>
      </section>

      <FilterBar
        key={filterKey}
        action={root.path}
        filters={filters}
        subcategories={subcategories}
        activeSubcategory={activeSubcategory}
      />

      <section aria-label={`${root.name} products`} className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-stone-900">Products</h2>
          {products.length > 0 ? (
            <p className="text-sm text-stone-500">
              {products.length} {products.length === 1 ? "product" : "products"}
            </p>
          ) : null}
        </div>

        {products.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : filters.hasActiveFilters ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
            <p className="text-base font-semibold text-stone-900">
              No products match these filters
            </p>
            <p className="mt-1 text-sm text-stone-600">
              {filters.minGreaterThanMax
                ? "Your minimum price is higher than your maximum price. Adjust the range or clear the filters to see everything."
                : "Try a different search term, subcategory or price range."}
            </p>
            <Link
              href={root.path}
              className="mt-4 inline-flex rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700"
            >
              Reset filters
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
            <p className="text-base font-semibold text-stone-900">
              Products coming soon
            </p>
            <p className="mt-1 text-sm text-stone-600">
              New {root.name.toLowerCase()} are on the way — contact us at{" "}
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
