import type { Metadata } from "next";
import {
  CategoryManager,
  type CategoryCounts,
  type RootView,
  type SubcategoryView,
} from "@/components/admin/category-manager";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS } from "@/lib/site";

/**
 * `/admin/categories` (FR-6.8, T6.8): the two fixed roots with their
 * subcategories — create / edit / activate / delete, all live on the next
 * request (every storefront page is request-rendered; no deploy, no cache
 * purge). Guarded by app/admin/layout.tsx; mutations re-check in actions.
 */
export const metadata: Metadata = {
  title: "Categories",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

type CategoryRow = {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
};

type ProductRow = { category_id: string; status: string };

export default async function AdminCategoriesPage() {
  const admin = createAdminClient();

  const [categoriesResult, productsResult] = await Promise.all([
    admin
      .from("categories")
      .select("id, parent_id, name, slug, description, sort_order, is_active")
      .order("sort_order")
      .order("name"),
    admin.from("products").select("category_id, status").limit(1000),
  ]);
  if (categoriesResult.error) {
    console.error(`[admin] categories load failed: ${categoriesResult.error.message}`);
    throw new Error("Could not load categories.");
  }
  if (productsResult.error) {
    console.error(`[admin] product counts failed: ${productsResult.error.message}`);
    throw new Error("Could not load product counts.");
  }

  const rows = (categoriesResult.data ?? []) as CategoryRow[];
  const roots: RootView[] = rows
    .filter((row) => row.parent_id === null)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name, slug }) => ({ id, name, slug }));
  const subcategories: SubcategoryView[] = rows
    .filter((row) => row.parent_id !== null)
    .map((row) => ({
      id: row.id,
      parent_id: row.parent_id as string,
      name: row.name,
      slug: row.slug,
      description: row.description,
      sort_order: row.sort_order,
      is_active: row.is_active,
    }));

  // Per-subcategory product counts drive the deactivate confirmation and the
  // delete guard (FR-6.8).
  const counts: CategoryCounts = {};
  for (const row of rows) counts[row.id] = { total: 0, published: 0 };
  for (const product of (productsResult.data ?? []) as ProductRow[]) {
    const bucket = counts[product.category_id];
    if (!bucket) continue;
    bucket.total += 1;
    if (product.status === "published") bucket.published += 1;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Categories</h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          The two main categories are fixed; manage their subcategories here. Changes reach
          the storefront filters and the product form on the next request — no deploy.
        </p>
      </header>
      <CategoryManager roots={roots} subcategories={subcategories} counts={counts} />
    </div>
  );
}
