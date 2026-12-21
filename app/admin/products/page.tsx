import type { Metadata } from "next";
import Link from "next/link";
import { PRODUCT_STATUS_BADGES, parseProductFilters } from "@/lib/admin/products";
import { subcategoryIdsForRoot } from "@/lib/admin/queue";
import { ProductCover } from "@/components/product-cover";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, formatUsdExact } from "@/lib/site";

/**
 * `/admin/products` (FR-6.5, T6.7): product list with the `?category=` /
 * `?status=` filters that Category Management's "View products" link uses
 * (FR-6.8). Guarded by app/admin/layout.tsx; mutations re-check in actions.
 */
export const metadata: Metadata = {
  title: "Products",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

const ROW_LIMIT = 200;

const PRODUCT_SELECT = [
  "id",
  "title",
  "slug",
  "status",
  "price_usd",
  "is_featured_offer",
  "category_id",
  "cover_image_path",
  "file_path",
  "updated_at",
].join(", ");

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  status: string;
  price_usd: number | string;
  is_featured_offer: boolean;
  category_id: string;
  cover_image_path: string | null;
  file_path: string | null;
  updated_at: string;
};

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
};

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseProductFilters(params);
  const admin = createAdminClient();

  const categoriesResult = await admin
    .from("categories")
    .select("id, name, slug, parent_id, is_active")
    .order("sort_order")
    .order("name");
  if (categoriesResult.error) {
    console.error(`[admin] categories load failed: ${categoriesResult.error.message}`);
    throw new Error("Could not load categories.");
  }
  const categories = (categoriesResult.data ?? []) as CategoryRow[];
  const categoryById = new Map(categories.map((row) => [row.id, row]));

  let query = admin
    .from("products")
    .select(PRODUCT_SELECT)
    .order("updated_at", { ascending: false })
    .limit(ROW_LIMIT);

  if (filters.categoryId !== "all") {
    const selected = categoryById.get(filters.categoryId);
    if (selected && selected.parent_id === null) {
      // A root was chosen: expand to its subcategories (products only ever
      // reference subcategories — FR-6.8).
      const subIds = subcategoryIdsForRoot(
        categories.map((row) => ({ id: row.id, slug: row.slug, parent_id: row.parent_id })),
        selected.slug,
      );
      query = subIds.length > 0 ? query.in("category_id", subIds) : query.eq("category_id", "");
    } else {
      query = query.eq("category_id", filters.categoryId);
    }
  }
  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const productsResult = await query;
  if (productsResult.error) {
    console.error(`[admin] products load failed: ${productsResult.error.message}`);
    throw new Error("Could not load products.");
  }
  const products = (productsResult.data ?? []) as unknown as ProductRow[];

  const selectedCategory =
    filters.categoryId !== "all" ? categoryById.get(filters.categoryId) : undefined;
  const filterHeading = selectedCategory
    ? `Filtered by ${selectedCategory.name}`
    : "All products";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900">Products</h1>
          <p className="mt-1 text-sm text-stone-600">
            {filterHeading} · {products.length} shown (newest change first, max {ROW_LIMIT}).
          </p>
        </div>
        <Link
          href="/admin/products/new"
          className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
        >
          New product
        </Link>
      </header>

      {/* ── Filters (GET — the categories page links here with ?category=) ── */}
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
      >
        <div>
          <label htmlFor="filter-category" className="mb-1.5 block text-sm font-medium text-stone-700">
            Category
          </label>
          <select
            id="filter-category"
            name="category"
            defaultValue={filters.categoryId}
            className="w-64 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
          >
            <option value="all">All categories</option>
            {categories.map((row) => (
              <option
                key={row.id}
                value={row.id}
                style={row.parent_id ? { paddingLeft: "1rem" } : undefined}
              >
                {row.parent_id ? `↳ ${row.name}` : row.name}
                {row.is_active ? "" : " (inactive)"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-status" className="mb-1.5 block text-sm font-medium text-stone-700">
            Status
          </label>
          <select
            id="filter-status"
            name="status"
            defaultValue={filters.status}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100"
        >
          Apply
        </button>
        {filters.categoryId !== "all" || filters.status !== "all" ? (
          <Link
            href="/admin/products"
            className="inline-flex items-center justify-center px-2 py-2.5 text-sm font-medium text-stone-600 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {products.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-stone-700">No products match this filter.</p>
          <p className="mt-1 text-sm text-stone-500">
            Create one with <span className="font-medium">New product</span>, or clear the filters.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-stone-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
                <th scope="col" className="px-4 py-3">Product</th>
                <th scope="col" className="px-4 py-3">Subcategory</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Price</th>
                <th scope="col" className="px-4 py-3">Updated</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {products.map((row) => {
                const badge = PRODUCT_STATUS_BADGES[row.status] ?? {
                  label: row.status,
                  className: "bg-stone-100 text-stone-700",
                };
                const category = categoryById.get(row.category_id);
                return (
                  <tr key={row.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="hidden sm:block">
                          <ProductCover
                            path={row.cover_image_path}
                            title={row.title}
                            className="size-11 rounded-lg"
                            sizes="44px"
                          />
                        </div>
                        <div>
                          <Link
                            href={`/admin/products/${row.id}`}
                            className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
                          >
                            {row.title}
                          </Link>
                          <p className="font-mono text-xs text-stone-500">/{row.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      {category ? category.name : "—"}
                      {category && !category.is_active ? (
                        <span className="ml-1 text-xs text-amber-700">(inactive)</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {row.is_featured_offer && row.status === "published" ? (
                        <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">
                          ★ Offer
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-medium text-stone-900">
                      {formatUsdExact(Number(row.price_usd))}
                    </td>
                    <td className="px-4 py-3 text-stone-600">{formatDate(row.updated_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-3 text-sm">
                        <Link
                          href={`/admin/products/${row.id}`}
                          className="font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
                        >
                          Edit
                        </Link>
                        {row.status === "published" ? (
                          <Link
                            href={`/product/${row.slug}`}
                            className="font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
                          >
                            View
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
