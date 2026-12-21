import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductForm, type ProductFormValues } from "@/components/admin/product-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, formatUsdExact } from "@/lib/site";

/**
 * `/admin/products/[id]` — edit a product (FR-6.5, T6.7). The form posts to
 * the same server actions as "new"; the archive-aware delete lives in the
 * danger zone (FR-6.5.2).
 */
export const metadata: Metadata = {
  title: "Edit product",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
};

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const admin = createAdminClient();

  const [categoriesResult, productResult] = await Promise.all([
    admin
      .from("categories")
      .select("id, name, slug, parent_id, is_active")
      .order("sort_order")
      .order("name"),
    admin
      .from("products")
      .select(
        "id, title, slug, tagline, description, price_usd, compare_at_price_usd, category_id, status, is_featured_offer, cover_image_path, file_path, file_name, file_size_bytes",
      )
      .eq("id", id)
      .maybeSingle<ProductFormValues>(),
  ]);

  if (categoriesResult.error) {
    console.error(`[admin] categories load failed: ${categoriesResult.error.message}`);
    throw new Error("Could not load categories.");
  }
  if (productResult.error) {
    console.error(`[admin] product load failed for ${id}: ${productResult.error.message}`);
    throw new Error("Could not load this product.");
  }
  if (!productResult.data) notFound();
  const product = productResult.data;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <Link
          href="/admin/products"
          className="text-sm font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
        >
          ← Back to products
        </Link>
      </nav>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">{product.title}</h1>
        <span className="text-sm font-medium text-stone-500">
          {formatUsdExact(Number(product.price_usd))}
        </span>
      </header>
      <ProductForm categories={(categoriesResult.data ?? []) as CategoryRow[]} product={product} />
    </div>
  );
}
