import "server-only";
import { cache } from "react";
import { buildSearchOrFilter, orderClauses, type CatalogFilters } from "@/lib/catalog";
import type { CardProduct, CatalogProduct, SubcategoryOption } from "@/lib/catalog-data";
import { ROOT_SLUGS, type RootSlug } from "@/lib/site";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Read-only catalog queries added with the UI redesign (docs/ui-redesign.md):
 *   - per-subcategory product counts for the listing chips,
 *   - /search across both roots (same filters, sort and escaping as the listings),
 *   - "You might also like" on the product page.
 * All reads go through the products_public view with the publishable key, so
 * RLS and the view decide what is visible — exactly like lib/catalog-data.ts.
 */

const CARD_COLUMNS =
  "id, title, slug, tagline, price_usd, compare_at_price_usd, cover_image_path, is_featured_offer, subcategory_name, subcategory_slug, root_category_name, root_category_slug";

function toCard(row: Record<string, unknown>): CardProduct {
  return {
    ...(row as unknown as CardProduct),
    price_usd: Number(row.price_usd),
    compare_at_price_usd:
      row.compare_at_price_usd === null || row.compare_at_price_usd === undefined
        ? null
        : Number(row.compare_at_price_usd),
  };
}

export type SubcategoryCounts = Record<string, number>;

/** Number of visible products per subcategory slug (optionally for one root). */
export const getSubcategoryCounts = cache(async (rootSlug?: RootSlug): Promise<SubcategoryCounts> => {
  const supabase = createPublicClient();
  let query = supabase.from("products_public").select("subcategory_slug, root_category_slug");
  if (rootSlug) query = query.eq("root_category_slug", rootSlug);
  const result = await query;
  if (result.error) return {};
  const counts: SubcategoryCounts = {};
  for (const row of (result.data ?? []) as Array<{ subcategory_slug: string }>) {
    counts[row.subcategory_slug] = (counts[row.subcategory_slug] ?? 0) + 1;
  }
  return counts;
});

export type SearchSubcategory = SubcategoryOption & { root_slug: RootSlug };

export type SearchData = {
  products: CardProduct[];
  subcategories: SearchSubcategory[];
  activeSubcategory?: string;
};

/**
 * /search: the listing query without the root filter. Subcategory options are
 * the active subcategories of both roots (root order, then sort_order).
 */
export async function getSearchData(filters: CatalogFilters): Promise<SearchData> {
  const supabase = createPublicClient();

  const rootsResult = await supabase
    .from("categories")
    .select("id, slug")
    .is("parent_id", null)
    .in("slug", [...ROOT_SLUGS]);
  const roots = ((rootsResult.data ?? []) as Array<{ id: string; slug: RootSlug }>).sort(
    (a, b) => ROOT_SLUGS.indexOf(a.slug) - ROOT_SLUGS.indexOf(b.slug),
  );

  const subcategories: SearchSubcategory[] = [];
  for (const root of roots) {
    const subResult = await supabase
      .from("categories")
      .select("id, name, slug, sort_order")
      .eq("parent_id", root.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .returns<SubcategoryOption[]>();
    for (const option of subResult.data ?? []) subcategories.push({ ...option, root_slug: root.slug });
  }

  const activeSubcategory = filters.subcategory
    ? subcategories.find((option) => option.slug === filters.subcategory)?.slug
    : undefined;

  if (filters.minGreaterThanMax) {
    return { products: [], subcategories, activeSubcategory };
  }

  let query = supabase.from("products_public").select(CARD_COLUMNS);
  if (filters.q) query = query.or(buildSearchOrFilter(filters.q));
  if (activeSubcategory) query = query.eq("subcategory_slug", activeSubcategory);
  if (filters.min !== undefined) query = query.gte("price_usd", filters.min);
  if (filters.max !== undefined) query = query.lte("price_usd", filters.max);

  let ordered = query;
  for (const clause of orderClauses(filters.sort)) {
    ordered = ordered.order(clause.column, { ascending: clause.ascending });
  }
  const result = await ordered;
  if (result.error) {
    throw new Error(`Search query failed: ${result.error.message}`);
  }
  const rows = (result.data ?? []) as unknown as Array<Record<string, unknown>>;
  return { products: rows.map(toCard), subcategories, activeSubcategory };
}

/** Up to `limit` other products of the same root, same subcategory first, newest first. */
export async function getRelatedProducts(product: CatalogProduct, limit = 3): Promise<CardProduct[]> {
  const supabase = createPublicClient();
  const result = await supabase
    .from("products_public")
    .select(CARD_COLUMNS)
    .eq("root_category_slug", product.root_category_slug)
    .neq("slug", product.slug)
    .order("created_at", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true })
    .limit(24);
  if (result.error) return [];
  const others = ((result.data ?? []) as unknown as Array<Record<string, unknown>>).map(toCard);
  return [
    ...others.filter((p) => p.subcategory_slug === product.subcategory_slug),
    ...others.filter((p) => p.subcategory_slug !== product.subcategory_slug),
  ].slice(0, limit);
}
