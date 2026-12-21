"use server";

import { revalidatePath } from "next/cache";
import { adminContext } from "@/lib/admin/context";
import {
  createSubcategoryCore,
  deleteSubcategoryCore,
  toggleSubcategoryActiveCore,
  updateSubcategoryCore,
  type CategoryActionResult,
} from "@/lib/admin/categories";

/**
 * Category management server actions (FR-6.8, plan.md M6 T6.8). Thin
 * wrappers: `requireAdmin()` (role + aal2) on every call, then the
 * service-role client; cores in lib/admin/categories.ts stay pure and
 * mirror the DB constraints.
 */

function refreshCategories(): void {
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
}

export async function createSubcategory(input: {
  [key: string]: unknown;
}): Promise<CategoryActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await createSubcategoryCore(ctx.admin, input);
    if (result.ok) refreshCategories();
    return result;
  } catch (error) {
    console.error(
      `[admin] create subcategory failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function updateSubcategory(input: {
  id?: unknown;
  [key: string]: unknown;
}): Promise<CategoryActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await updateSubcategoryCore(ctx.admin, input?.id, input);
    if (result.ok) refreshCategories();
    return result;
  } catch (error) {
    console.error(
      `[admin] update subcategory failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function deleteSubcategory(input: {
  id?: unknown;
}): Promise<CategoryActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await deleteSubcategoryCore(ctx.admin, input?.id);
    if (result.ok) refreshCategories();
    return result;
  } catch (error) {
    console.error(
      `[admin] delete subcategory failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function toggleSubcategoryActive(input: {
  id?: unknown;
}): Promise<CategoryActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await toggleSubcategoryActiveCore(ctx.admin, input?.id);
    if (result.ok) refreshCategories();
    return result;
  } catch (error) {
    console.error(
      `[admin] toggle subcategory failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}
