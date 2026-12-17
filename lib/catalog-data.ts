import "server-only";
import { cache } from "react";
import {
  buildSearchOrFilter,
  orderClauses,
  type CatalogFilters,
} from "@/lib/catalog";
import { isRootSlug, ROOTS, type RootSlug } from "@/lib/site";
import { createPublicClient } from "@/lib/supabase/public";

/** Row shape returned by the products_public view (specs.md Appendix A §8c + 0005). */
export type CatalogProduct = {
  id: string;
  title: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  price_usd: number;
  compare_at_price_usd: number | null;
  cover_image_path: string | null;
  is_featured_offer: boolean;
  status: string;
  created_at: string;
  subcategory_id: string;
  subcategory_name: string;
  subcategory_slug: string;
  root_category_id: string;
  root_category_name: string;
  root_category_slug: RootSlug;
  sort_order: number;
};

export type CardProduct = Pick<
  CatalogProduct,
  | "id"
  | "title"
  | "slug"
  | "tagline"
  | "price_usd"
  | "compare_at_price_usd"
  | "cover_image_path"
  | "is_featured_offer"
  | "subcategory_name"
  | "subcategory_slug"
  | "root_category_name"
  | "root_category_slug"
>;

export type SubcategoryOption = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
};

const CARD_COLUMNS =
  "id, title, slug, tagline, price_usd, compare_at_price_usd, cover_image_path, is_featured_offer, subcategory_name, subcategory_slug, root_category_name, root_category_slug";

const DETAIL_COLUMNS = `${CARD_COLUMNS}, description, status, created_at, subcategory_id, root_category_id, sort_order`;

function normalizeProduct(row: Record<string, unknown>): CatalogProduct {
  return {
    ...(row as unknown as CatalogProduct),
    price_usd: Number(row.price_usd),
    compare_at_price_usd:
      row.compare_at_price_usd === null || row.compare_at_price_usd === undefined
        ? null
        : Number(row.compare_at_price_usd),
    sort_order: Number(row.sort_order ?? 0),
  };
}

export type ListingData = {
  products: CardProduct[];
  subcategories: SubcategoryOption[];
  /** The requested subcategory when it exists and is active under this root. */
  activeSubcategory?: string;
};

/**
 * Single `products_public` query for the listing plus one query for the active
 * subcategory options of that root (ordered by sort_order). Unknown or
 * inactive subcategory slugs are ignored (FR-1.8).
 */
export async function getListingData(
  rootSlug: RootSlug,
  filters: CatalogFilters,
): Promise<ListingData> {
  const supabase = createPublicClient();

  const rootResult = await supabase
    .from("categories")
    .select("id")
    .eq("slug", rootSlug)
    .is("parent_id", null)
    .maybeSingle<{ id: string }>();

  if (rootResult.error || !rootResult.data) {
    return { products: [], subcategories: [] };
  }

  const subResult = await supabase
    .from("categories")
    .select("id, name, slug, sort_order")
    .eq("parent_id", rootResult.data.id)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .returns<SubcategoryOption[]>();

  const subcategories = subResult.data ?? [];
  const activeSubcategory = filters.subcategory
    ? subcategories.find((option) => option.slug === filters.subcategory)?.slug
    : undefined;

  if (filters.minGreaterThanMax) {
    return { products: [], subcategories, activeSubcategory };
  }

  let query = supabase
    .from("products_public")
    .select(CARD_COLUMNS)
    .eq("root_category_slug", rootSlug);

  if (filters.q) {
    query = query.or(buildSearchOrFilter(filters.q));
  }
  if (activeSubcategory) {
    query = query.eq("subcategory_slug", activeSubcategory);
  }
  if (filters.min !== undefined) {
    query = query.gte("price_usd", filters.min);
  }
  if (filters.max !== undefined) {
    query = query.lte("price_usd", filters.max);
  }

  let ordered = query;
  for (const clause of orderClauses(filters.sort)) {
    ordered = ordered.order(clause.column, { ascending: clause.ascending });
  }
  const result = await ordered;
  if (result.error) {
    throw new Error(`Catalog listing query failed: ${result.error.message}`);
  }

  const rows = (result.data ?? []) as unknown as Array<Record<string, unknown>>;
  return {
    products: rows.map((row) => ({
      ...(row as unknown as CardProduct),
      price_usd: Number(row.price_usd),
      compare_at_price_usd:
        row.compare_at_price_usd === null || row.compare_at_price_usd === undefined
          ? null
          : Number(row.compare_at_price_usd),
    })),
    subcategories,
    activeSubcategory,
  };
}

/** The single published featured Offer (FR-2). Null when none or hidden. */
export const getFeaturedOffer = cache(async (): Promise<CatalogProduct | null> => {
  const supabase = createPublicClient();
  const result = await supabase
    .from("products_public")
    .select(DETAIL_COLUMNS)
    .eq("is_featured_offer", true)
    .limit(1)
    .maybeSingle<Record<string, unknown>>();

  if (result.error) {
    throw new Error(`Featured offer query failed: ${result.error.message}`);
  }
  return result.data ? normalizeProduct(result.data) : null;
});

/** Newest published products across both roots, excluding the featured Offer. */
export const getNewestProducts = cache(async (limit = 8): Promise<CardProduct[]> => {
  const supabase = createPublicClient();
  const result = await supabase
    .from("products_public")
    .select(CARD_COLUMNS)
    .eq("is_featured_offer", false)
    .order("created_at", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true })
    .limit(limit);

  if (result.error) {
    throw new Error(`Newest products query failed: ${result.error.message}`);
  }
  return (result.data ?? []).map((row: Record<string, unknown>) => ({
    ...(row as unknown as CardProduct),
    price_usd: Number(row.price_usd),
    compare_at_price_usd:
      row.compare_at_price_usd === null || row.compare_at_price_usd === undefined
        ? null
        : Number(row.compare_at_price_usd),
  }));
});

/**
 * Single published, visible product by slug (FR-3). Unpublished/archived
 * products and products in inactive subcategories are filtered out by the
 * view + RLS, so callers receive null and render 404.
 */
export const getProductBySlug = cache(async (slug: string): Promise<CatalogProduct | null> => {
  const supabase = createPublicClient();
  const result = await supabase
    .from("products_public")
    .select(DETAIL_COLUMNS)
    .eq("slug", slug)
    .limit(1)
    .maybeSingle<Record<string, unknown>>();

  if (result.error) {
    throw new Error(`Product query failed: ${result.error.message}`);
  }
  if (!result.data) return null;

  const product = normalizeProduct(result.data);
  if (!isRootSlug(product.root_category_slug) || !ROOTS[product.root_category_slug]) {
    return null;
  }
  return product;
});

/** Published products for sitemap.xml (single view query). */
export async function getPublishedProductsForSitemap(): Promise<
  Array<{ slug: string; created_at: string }>
> {
  const supabase = createPublicClient();
  const result = await supabase
    .from("products_public")
    .select("slug, created_at")
    .order("created_at", { ascending: false });
  if (result.error) {
    throw new Error(`Sitemap products query failed: ${result.error.message}`);
  }
  return (result.data ?? []) as Array<{ slug: string; created_at: string }>;
}
