import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin/product-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS } from "@/lib/site";

/** `/admin/products/new` — create a product (FR-6.5, T6.7). */
export const metadata: Metadata = {
  title: "New product",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
};

export default async function NewProductPage() {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("categories")
    .select("id, name, slug, parent_id, is_active")
    .order("sort_order")
    .order("name");
  if (error) {
    console.error(`[admin] categories load failed: ${error.message}`);
    throw new Error("Could not load categories.");
  }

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
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">New product</h1>
        <p className="mt-1 text-sm text-stone-600">
          Save as a draft any time — publishing requires the deliverable file.
        </p>
      </header>
      <ProductForm categories={(data ?? []) as CategoryRow[]} product={null} />
    </div>
  );
}
