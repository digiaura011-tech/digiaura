import Link from "next/link";
import type { ReactNode } from "react";
import { parseCatalogParams, type CatalogFilters, type SearchParamsRecord } from "@/lib/catalog";
import { getListingData, type CardProduct, type SubcategoryOption } from "@/lib/catalog-data";
import { getSearchData, getSubcategoryCounts } from "@/lib/search-data";
import { ROOTS, formatUsd, type RootSlug } from "@/lib/site";
import { catalogHref } from "@/components/catalog/catalog-url";
import { FilterForm, MobileFilters, SortSelect } from "@/components/catalog/filter-bar";
import { tplButton } from "@/components/catalog/template-styles";
import { ProductCard } from "@/components/product-card";
import { ProductCover } from "@/components/product-cover";
import { PackageIcon, SlidersIcon, XIcon } from "@/components/ui/icons";

/** Header copy, word for word from the template (src/pages/Listing.tsx). */
const LISTING_INTRO: Record<RootSlug | "search", string> = {
  "digital-assets": "AI workflows, courses, templates and design resources — ready to download.",
  ebooks: "Practical reads on business, AI and creative work.",
  search: "Search across Digital Assets and Ebooks.",
};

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
  const [{ products, subcategories, activeSubcategory }, counts] = await Promise.all([
    getListingData(rootSlug, filters),
    getSubcategoryCounts(rootSlug),
  ]);
  const activeName = subcategories.find((option) => option.slug === activeSubcategory)?.name;

  return (
    <ListingView
      action={root.path}
      rootSlug={rootSlug}
      title={activeName ?? root.name}
      sectionName={root.name}
      intro={LISTING_INTRO[rootSlug]}
      breadcrumb={
        activeName ? [{ label: root.name, href: root.path }, { label: activeName }] : [{ label: root.name }]
      }
      filters={filters}
      products={products}
      subcategories={subcategories}
      counts={counts}
      activeSubcategory={activeSubcategory}
    />
  );
}

/** /search: the same listing across Digital Assets and Ebooks. */
export async function SearchListing({ searchParams }: { searchParams: SearchParamsRecord }) {
  const filters = parseCatalogParams(searchParams);
  const [{ products, subcategories, activeSubcategory }, counts] = await Promise.all([
    getSearchData(filters),
    getSubcategoryCounts(),
  ]);

  return (
    <ListingView
      action="/search"
      title={filters.q ? `Results for “${filters.q}”` : "Search"}
      sectionName="Search"
      intro={LISTING_INTRO.search}
      breadcrumb={[{ label: "Search" }]}
      filters={filters}
      products={products}
      subcategories={subcategories}
      counts={counts}
      activeSubcategory={activeSubcategory}
    />
  );
}

type ListingViewProps = {
  action: string;
  rootSlug?: RootSlug;
  title: string;
  sectionName: string;
  intro: string;
  breadcrumb: { label: string; href?: string }[];
  filters: CatalogFilters;
  products: CardProduct[];
  subcategories: SubcategoryOption[];
  counts: Record<string, number>;
  activeSubcategory?: string;
};

function ListingView({
  action,
  rootSlug,
  title,
  sectionName,
  intro,
  breadcrumb,
  filters,
  products,
  subcategories,
  counts,
  activeSubcategory,
}: ListingViewProps) {
  const filterKey = JSON.stringify({
    q: filters.q,
    subcategory: activeSubcategory ?? filters.subcategory ?? "",
    min: filters.min ?? "",
    max: filters.max ?? "",
    sort: filters.sort,
  });

  // Chips: subcategories that have products, plus the active one.
  const chips = subcategories.filter(
    (option) => (counts[option.slug] ?? 0) > 0 || option.slug === activeSubcategory,
  );

  // Removable tags for the keyword and price filters (subcategory is in the chip bar).
  const tags: { label: string; href: string }[] = [];
  if (filters.q) {
    tags.push({
      label: `“${filters.q}”`,
      href: catalogHref(action, { subcategory: activeSubcategory, min: filters.min, max: filters.max, sort: filters.sort }),
    });
  }
  if (filters.min !== undefined || filters.max !== undefined) {
    tags.push({
      label:
        filters.min !== undefined && filters.max !== undefined
          ? `${formatUsd(filters.min)} – ${formatUsd(filters.max)}`
          : filters.min !== undefined
            ? `From ${formatUsd(filters.min)}`
            : `Up to ${formatUsd(filters.max as number)}`,
      href: catalogHref(action, { q: filters.q, subcategory: activeSubcategory, sort: filters.sort }),
    });
  }

  const countLabel = `${products.length} ${products.length === 1 ? "product" : "products"}`;

  return (
    <>
      {/* Dark header band, continuous with the dark site header */}
      <section aria-labelledby="listing-heading" className="on-dark relative isolate overflow-hidden bg-ink-950 text-white">
        <div aria-hidden="true" className="absolute -top-40 -left-32 -z-10 size-[480px] rounded-full bg-aura-400/20 blur-[120px]" />
        <div
          aria-hidden="true"
          className={`absolute top-0 right-[-8%] -z-10 size-[440px] rounded-full blur-[120px] ${
            rootSlug === "ebooks" ? "bg-[#fbbf24]/20" : "bg-violet-glow/25"
          }`}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_90%)]"
        />

        <div className="container-page grid items-center gap-8 py-12 sm:py-14 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            <nav aria-label="Breadcrumb" className="text-sm text-white/60">
              <ol className="flex flex-wrap items-center gap-1.5">
                <li>
                  <Link href="/" className="hover:text-white">
                    Home
                  </Link>
                </li>
                {breadcrumb.map((crumb) => (
                  <li key={crumb.label} className="flex items-center gap-1.5">
                    <span aria-hidden="true">/</span>
                    {crumb.href ? (
                      <Link href={crumb.href} className="hover:text-white">
                        {crumb.label}
                      </Link>
                    ) : (
                      <span aria-current="page" className="text-white">
                        {crumb.label}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
            <h1
              id="listing-heading"
              className="mt-4 text-[36px] leading-[1.08] font-extrabold tracking-tight text-white sm:text-[48px]"
            >
              {title}
            </h1>
            <p className="mt-3 max-w-xl text-[17px] leading-relaxed text-white/70">{intro}</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm text-white/80">
              <span className="size-1.5 rounded-full bg-aura-400" aria-hidden="true" />
              <span className="tabular">{countLabel}</span>
            </p>
          </div>
          <HeaderFan products={products} />
        </div>
      </section>

      {/* Sticky toolbar: subcategories, sort, filters */}
      <div className="sticky top-16 z-30 border-b border-line bg-white/95 shadow-[0_1px_0_rgb(18_23_38/0.02)]">
        <div className="container-page flex flex-wrap items-center gap-3 py-3 sm:flex-nowrap">
          {chips.length > 0 ? (
            <ul
              aria-label="Subcategories"
              className="order-2 -my-1 flex w-full min-w-0 gap-2 overflow-x-auto py-1 pr-8 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] sm:order-1 sm:w-auto sm:flex-1"
            >
              <li className="shrink-0">
                <Chip
                  active={!activeSubcategory}
                  href={catalogHref(action, { q: filters.q, min: filters.min, max: filters.max, sort: filters.sort })}
                >
                  All
                </Chip>
              </li>
              {chips.map((option) => (
                <li key={option.id} className="shrink-0">
                  <Chip
                    active={activeSubcategory === option.slug}
                    href={catalogHref(action, {
                      q: filters.q,
                      subcategory: option.slug,
                      min: filters.min,
                      max: filters.max,
                      sort: filters.sort,
                    })}
                  >
                    {option.name} <span className="tabular opacity-60">{counts[option.slug] ?? 0}</span>
                  </Chip>
                </li>
              ))}
            </ul>
          ) : (
            <div className="hidden flex-1 sm:block" />
          )}
          <div className="order-1 ml-auto flex shrink-0 items-center gap-2 sm:order-2">
            <MobileFilters
              key={`m-${filterKey}`}
              action={action}
              filters={filters}
              activeSubcategory={activeSubcategory}
            />
            <SortSelect
              key={`s-${filterKey}`}
              action={action}
              filters={filters}
              activeSubcategory={activeSubcategory}
            />
          </div>
        </div>
      </div>

      <div className="container-page py-10 sm:py-12">
        <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block" aria-label="Filters">
            <div className="sticky top-36 rounded-[22px] border border-line bg-white p-6 shadow-card">
              <p className="mb-5 flex items-center gap-2 font-display text-lg font-bold text-ink-950">
                <SlidersIcon size={18} aria-hidden="true" className="text-aura-600" /> Filters
              </p>
              <FilterForm
                key={filterKey}
                action={action}
                filters={filters}
                activeSubcategory={activeSubcategory}
                idPrefix="catalog"
              />
            </div>
          </aside>

          <section aria-label={`${sectionName} products`} className="min-w-0">
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <p className="tabular mr-2 text-[15px] text-ink-500">Showing {countLabel}</p>
              {tags.map((tag) => (
                <Link
                  key={tag.label}
                  href={tag.href}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-aura-50 px-3 text-sm font-semibold text-aura-700 ring-1 ring-aura-600/15 hover:bg-aura-100"
                  aria-label={`Remove filter ${tag.label}`}
                >
                  {tag.label} <XIcon size={14} aria-hidden="true" />
                </Link>
              ))}
              {filters.hasActiveFilters ? (
                <Link
                  href={action}
                  className="text-sm font-semibold text-ink-500 underline underline-offset-4 hover:text-ink-950"
                >
                  Clear all
                </Link>
              ) : null}
            </div>

            {products.length > 0 ? (
              <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => (
                  <li key={product.id}>
                    <ProductCard product={product} headingLevel={2} />
                  </li>
                ))}
              </ul>
            ) : filters.hasActiveFilters ? (
              <EmptyState
                title="No products match these filters"
                action={
                  <Link href={action} className={tplButton("secondary")}>
                    Reset filters
                  </Link>
                }
              >
                {filters.minGreaterThanMax
                  ? "Your minimum price is higher than your maximum price. Adjust the range or clear the filters to see everything."
                  : "Try a different search or remove a filter."}
              </EmptyState>
            ) : (
              <EmptyState title="No products match">New products are on the way — check back soon.</EmptyState>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Template EmptyState (src/components/ui/States.tsx). */
function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[20px] border border-dashed border-line-strong bg-white px-6 py-14 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-aura-50 text-aura-600">
        <PackageIcon size={24} aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold text-ink-950">{title}</h2>
      {children ? <p className="mt-1.5 max-w-md text-ink-500">{children}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

/**
 * Decorative fan of three covers from the current results (desktop only).
 * `decorative` covers have empty alt text and no title, so product titles
 * appear in the HTML only in the grid below (smoke order checks).
 */
function HeaderFan({ products }: { products: CardProduct[] }) {
  const items = products.slice(0, 3);
  if (items.length < 3) return <div className="hidden lg:block" aria-hidden="true" />;
  const positions = [
    "left-0 top-10 -rotate-[9deg]",
    "right-0 top-2 rotate-[8deg]",
    "left-[18%] top-16 rotate-[-1deg] z-10",
  ];
  return (
    <div aria-hidden="true" className="relative hidden h-[250px] lg:block">
      {items.map((product, index) => (
        <div
          key={product.id}
          className={`absolute w-[62%] overflow-hidden rounded-2xl border border-white/10 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.7)] ${positions[index]}`}
        >
          <ProductCover
            path={product.cover_image_path}
            title={product.title}
            decorative
            subcategorySlug={product.subcategory_slug}
            subcategoryName={product.subcategory_name}
            rootSlug={product.root_category_slug}
            sizes="240px"
            className="aspect-[4/3]"
          />
        </div>
      ))}
    </div>
  );
}

function Chip({ active, href, children }: { active: boolean; href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
        active
          ? "border-ink-950 bg-ink-950 text-white"
          : "border-line-strong bg-white text-ink-700 hover:border-ink-300 hover:text-ink-950"
      }`}
    >
      {children}
    </Link>
  );
}
