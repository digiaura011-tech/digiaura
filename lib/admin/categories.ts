/**
 * Category management cores (FR-6.8, plan.md M6 T6.8).
 *
 * Pure module (no `next/cache` / server-only imports) — the wrappers in
 * actions/admin/categories.ts add `requireAdmin()` + `revalidatePath`.
 * Validation mirrors the database (parent must be a root, depth 2 is
 * enforced by the `categories_guard` trigger, unique name within the root +
 * unique slug are enforced by indexes), so an action failure is always a
 * clean message, never a raw SQL error.
 *
 * Roots are immutable in v1: every core here refuses to touch a row with
 * `parent_id IS NULL` even though the DB trigger would also block it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CATEGORY_MESSAGES,
  categorySchema,
  flattenCategoryErrors,
} from "@/lib/validation/category";

export type CategoryActionResult = {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SubcategoryRow = {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
};

function invalid(fieldErrors: Record<string, string>): CategoryActionResult {
  return { ok: false, message: CATEGORY_MESSAGES.invalid, fieldErrors };
}

/** Maps a unique-violation to the right field (name or slug), or null. */
function uniqueFieldErrors(
  message: string,
): Record<string, string> | null {
  if (message.includes("categories_parent_name_uniq")) {
    return { name: CATEGORY_MESSAGES.nameTaken };
  }
  if (message.includes("categories_slug_key")) {
    return { slug: CATEGORY_MESSAGES.slugTaken };
  }
  return null;
}

async function loadSubcategory(
  admin: SupabaseClient,
  id: string,
): Promise<{ row: SubcategoryRow | null; failed: boolean }> {
  const loaded = await admin
    .from("categories")
    .select("id, parent_id, name, slug")
    .eq("id", id)
    .maybeSingle<SubcategoryRow>();
  if (loaded.error) {
    console.error(`[admin] category load failed for ${id}: ${loaded.error.message}`);
    return { row: null, failed: true };
  }
  return { row: loaded.data, failed: false };
}

/** FR-6.8 create: name unique within its root, slug globally unique. */
export async function createSubcategoryCore(
  admin: SupabaseClient,
  raw: unknown,
): Promise<CategoryActionResult> {
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return invalid(flattenCategoryErrors(parsed.error));
  const data = parsed.data;
  const fieldErrors: Record<string, string> = {};

  const parent = await admin
    .from("categories")
    .select("id, parent_id")
    .eq("id", data.parentId)
    .maybeSingle<{ id: string; parent_id: string | null }>();
  if (parent.error) {
    console.error(`[admin] root lookup failed: ${parent.error.message}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  if (!parent.data || parent.data.parent_id !== null) {
    fieldErrors.parentId = CATEGORY_MESSAGES.notARoot;
  }

  if (Object.keys(fieldErrors).length === 0) {
    const [nameClash, slugClash] = await Promise.all([
      admin
        .from("categories")
        .select("id")
        .eq("parent_id", data.parentId)
        .eq("name", data.name)
        .maybeSingle<{ id: string }>(),
      admin.from("categories").select("id").eq("slug", data.slug).maybeSingle<{ id: string }>(),
    ]);
    if (nameClash.error || slugClash.error) {
      console.error(
        `[admin] uniqueness check failed: ${nameClash.error?.message ?? slugClash.error?.message}`,
      );
      return { ok: false, message: CATEGORY_MESSAGES.generic };
    }
    if (nameClash.data) fieldErrors.name = CATEGORY_MESSAGES.nameTaken;
    if (slugClash.data) fieldErrors.slug = CATEGORY_MESSAGES.slugTaken;
  }
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  const inserted = await admin
    .from("categories")
    .insert({
      parent_id: data.parentId,
      name: data.name,
      slug: data.slug,
      description: data.description || null,
      sort_order: data.sortOrder,
      is_active: data.isActive,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (inserted.error) {
    if (inserted.error.code === "23505") {
      const mapped = uniqueFieldErrors(inserted.error.message);
      if (mapped) return invalid(mapped);
    }
    console.error(`[admin] category insert failed: ${inserted.error.message}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  if (!inserted.data) return { ok: false, message: CATEGORY_MESSAGES.generic };

  return { ok: true, message: CATEGORY_MESSAGES.created };
}

/** FR-6.8 edit: name, slug, description, sort_order, is_active — subs only. */
export async function updateSubcategoryCore(
  admin: SupabaseClient,
  rawId: unknown,
  raw: unknown,
): Promise<CategoryActionResult> {
  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
    return { ok: false, message: CATEGORY_MESSAGES.notFound };
  }
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return invalid(flattenCategoryErrors(parsed.error));
  const data = parsed.data;

  const { row, failed } = await loadSubcategory(admin, rawId);
  if (failed) return { ok: false, message: CATEGORY_MESSAGES.generic };
  if (!row) return { ok: false, message: CATEGORY_MESSAGES.notFound };
  if (row.parent_id === null) {
    return { ok: false, message: CATEGORY_MESSAGES.notASubcategory };
  }
  if (row.parent_id !== data.parentId) {
    // Moving between roots is not part of v1 — keep the row where it is.
    return invalid({ parentId: CATEGORY_MESSAGES.notARoot });
  }

  const [nameClash, slugClash] = await Promise.all([
    admin
      .from("categories")
      .select("id")
      .eq("parent_id", data.parentId)
      .eq("name", data.name)
      .neq("id", rawId)
      .maybeSingle<{ id: string }>(),
    admin
      .from("categories")
      .select("id")
      .eq("slug", data.slug)
      .neq("id", rawId)
      .maybeSingle<{ id: string }>(),
  ]);
  if (nameClash.error || slugClash.error) {
    console.error(
      `[admin] uniqueness check failed: ${nameClash.error?.message ?? slugClash.error?.message}`,
    );
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  const fieldErrors: Record<string, string> = {};
  if (nameClash.data) fieldErrors.name = CATEGORY_MESSAGES.nameTaken;
  if (slugClash.data) fieldErrors.slug = CATEGORY_MESSAGES.slugTaken;
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  const updated = await admin
    .from("categories")
    .update({
      name: data.name,
      slug: data.slug,
      description: data.description || null,
      sort_order: data.sortOrder,
      is_active: data.isActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", rawId)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (updated.error) {
    if (updated.error.code === "23505") {
      const mapped = uniqueFieldErrors(updated.error.message);
      if (mapped) return invalid(mapped);
    }
    console.error(`[admin] category update failed: ${updated.error.message}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  if (!updated.data) return { ok: false, message: CATEGORY_MESSAGES.notFound };

  return { ok: true, message: CATEGORY_MESSAGES.updated };
}

/**
 * FR-6.8 delete: blocked while any product references the subcategory
 * (`on delete restrict` + UI guard). Roots are never deletable.
 */
export async function deleteSubcategoryCore(
  admin: SupabaseClient,
  rawId: unknown,
): Promise<CategoryActionResult> {
  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
    return { ok: false, message: CATEGORY_MESSAGES.notFound };
  }
  const { row, failed } = await loadSubcategory(admin, rawId);
  if (failed) return { ok: false, message: CATEGORY_MESSAGES.generic };
  if (!row) return { ok: false, message: CATEGORY_MESSAGES.notFound };
  if (row.parent_id === null) {
    return { ok: false, message: CATEGORY_MESSAGES.notASubcategory };
  }

  const products = await admin
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", rawId);
  if (products.error) {
    console.error(`[admin] product count failed: ${products.error.message}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  const count = products.count ?? 0;
  if (count > 0) {
    return { ok: false, message: CATEGORY_MESSAGES.hasProducts(row.name, count) };
  }

  const removed = await admin
    .from("categories")
    .delete()
    .eq("id", rawId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (removed.error) {
    // 23503: a product was created between the count and the delete.
    if (removed.error.code === "23503") {
      return { ok: false, message: CATEGORY_MESSAGES.deleteBlocked(row.name) };
    }
    console.error(`[admin] category delete failed: ${removed.error.message}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  if (!removed.data) return { ok: false, message: CATEGORY_MESSAGES.notFound };

  return { ok: true, message: CATEGORY_MESSAGES.deleted };
}

/**
 * FR-6.8 activate / deactivate. Deactivation hides the subcategory and its
 * products from the storefront without touching `products.category_id`, and
 * the message states exactly how many published products go hidden (the UI
 * shows the same count in its confirmation dialog).
 */
export async function toggleSubcategoryActiveCore(
  admin: SupabaseClient,
  rawId: unknown,
): Promise<CategoryActionResult> {
  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
    return { ok: false, message: CATEGORY_MESSAGES.notFound };
  }
  const { row, failed } = await loadSubcategory(admin, rawId);
  if (failed) return { ok: false, message: CATEGORY_MESSAGES.generic };
  if (!row) return { ok: false, message: CATEGORY_MESSAGES.notFound };
  if (row.parent_id === null) {
    return { ok: false, message: CATEGORY_MESSAGES.notASubcategory };
  }

  const current = await admin
    .from("categories")
    .select("is_active")
    .eq("id", rawId)
    .maybeSingle<{ is_active: boolean }>();
  if (current.error || !current.data) {
    console.error(`[admin] category read failed: ${current.error?.message ?? "no row"}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }
  const activating = !current.data.is_active;
  let message: string;

  if (!activating) {
    const published = await admin
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", rawId)
      .eq("status", "published");
    if (published.error) {
      console.error(`[admin] product count failed: ${published.error.message}`);
      return { ok: false, message: CATEGORY_MESSAGES.generic };
    }
    const count = published.count ?? 0;
    message = `“${row.name}” deactivated — ${count} published product${count === 1 ? "" : "s"} now hidden from the storefront.`;
  } else {
    message = `“${row.name}” reactivated — its products are visible again.`;
  }

  const updated = await admin
    .from("categories")
    .update({ is_active: activating, updated_at: new Date().toISOString() })
    .eq("id", rawId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (updated.error || !updated.data) {
    console.error(`[admin] category toggle failed: ${updated.error?.message ?? "no row"}`);
    return { ok: false, message: CATEGORY_MESSAGES.generic };
  }

  return { ok: true, message };
}
