import "server-only";
import { cache } from "react";
import type { CardProduct } from "@/lib/catalog-data";
import { isRootSlug, type RootSlug } from "@/lib/site";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Read-only data for the redesigned Home page (docs/ui-redesign.md): every
 * published product (cards only) and the active subcategories per root, so
 * the collection cards, category rows and hero wall show real records only.
 * Two public queries — same view + RLS as the catalog listings.
 */

export type HomeProduct = CardProduct & { created_at: string };

export type HomeCollection = {
  slug: RootSlug;
  name: string;
  description: string | null;
  subcategories: Array<{ slug: string; name: string; productCount: number }>;
  productCount: number;
};

export type HomeCatalog = {
  products: HomeProduct[];
  collections: HomeCollection[];
};

const HOME_COLUMNS =
  "id, title, slug, tagline, price_usd, compare_at_price_usd, cover_image_path, is_featured_offer, subcategory_name, subcategory_slug, root_category_name, root_category_slug, created_at";

/** Safety cap: Home never renders more than this many products in total. */
const HOME_PRODUCT_LIMIT = 200;

type CategoryRow = {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
};

export const getHomeCatalog = cache(async (): Promise<HomeCatalog> => {
  const supabase = createPublicClient();
  const [productResult, categoryResult] = await Promise.all([
    supabase
      .from("products_public")
      .select(HOME_COLUMNS)
      .order("created_at", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .limit(HOME_PRODUCT_LIMIT),
    supabase
      .from("categories")
      .select("id, parent_id, name, slug, description, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .returns<CategoryRow[]>(),
  ]);

  if (productResult.error) {
    throw new Error(`Home products query failed: ${productResult.error.message}`);
  }

  const products: HomeProduct[] = ((productResult.data ?? []) as unknown as Array<Record<string, unknown>>).map(
    (row) => ({
      ...(row as unknown as HomeProduct),
      price_usd: Number(row.price_usd),
      compare_at_price_usd:
        row.compare_at_price_usd === null || row.compare_at_price_usd === undefined
          ? null
          : Number(row.compare_at_price_usd),
    }),
  );

  // Categories only decorate the collection cards; if that query fails the
  // cards simply fall back to what the products themselves say.
  const categories = categoryResult.error ? [] : (categoryResult.data ?? []);
  const roots = categories.filter((c) => c.parent_id === null && isRootSlug(c.slug));

  const collections: HomeCollection[] = (["digital-assets", "ebooks"] as const).map((rootSlug) => {
    const root = roots.find((r) => r.slug === rootSlug);
    const inRoot = products.filter((p) => p.root_category_slug === rootSlug);
    const subs = root ? categories.filter((c) => c.parent_id === root.id) : [];
    return {
      slug: rootSlug,
      name: root?.name ?? inRoot[0]?.root_category_name ?? (rootSlug === "ebooks" ? "Ebooks" : "Digital Assets"),
      description: root?.description ?? null,
      subcategories: subs
        .map((s) => ({
          slug: s.slug,
          name: s.name,
          productCount: inRoot.filter((p) => p.subcategory_slug === s.slug).length,
        }))
        .filter((s) => s.productCount > 0),
      productCount: inRoot.length,
    };
  });

  return { products, collections };
});
