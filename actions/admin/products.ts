"use server";

import { revalidatePath } from "next/cache";
import { adminContext } from "@/lib/admin/context";
import {
  deleteProductCore,
  saveProductCore,
  type DeleteProductResult,
  type SaveProductResult,
} from "@/lib/admin/products";
import {
  COVER_BUCKET,
  FILE_BUCKET,
  coverExtFromMime,
  extFromFileName,
  stagingCoverPath,
  stagingFilePath,
} from "@/lib/admin/product-image";
import { PRODUCT_MESSAGES } from "@/lib/validation/product";

/**
 * Product admin server actions (FR-6.5 / FR-6.5.1, plan.md M6 T6.7).
 * Thin wrappers: `requireAdmin()` (role + aal2) on every call, then the
 * service-role client. File bytes never pass through an action — these only
 * mint signed upload URLs (path-only) and record paths (FR-6.5.1).
 */

export type MintUploadResult = {
  ok: boolean;
  message?: string;
  path?: string;
  token?: string;
};

/** Mint a signed upload URL for a raw cover image (staging object). */
export async function mintCoverUploadUrl(input: {
  contentType?: unknown;
}): Promise<MintUploadResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  const ext =
    typeof input?.contentType === "string" ? coverExtFromMime(input.contentType) : null;
  if (!ext) {
    return { ok: false, message: "Cover must be a JPG, PNG or WebP image." };
  }

  try {
    const path = stagingCoverPath(ext);
    const minted = await ctx.admin.storage
      .from(COVER_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (minted.error || !minted.data?.token) {
      console.error(`[admin] cover mint failed: ${minted.error?.message ?? "no token"}`);
      return { ok: false, message: PRODUCT_MESSAGES.generic };
    }
    return { ok: true, path, token: minted.data.token };
  } catch (error) {
    console.error(`[admin] cover mint failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
}

/** Mint a signed upload URL for the deliverable file (staging object). */
export async function mintProductFileUploadUrl(input: {
  fileName?: unknown;
}): Promise<MintUploadResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  if (typeof input?.fileName !== "string" || !input.fileName.trim() || input.fileName.length > 200) {
    return { ok: false, message: "Choose a file to upload." };
  }

  try {
    const path = stagingFilePath(extFromFileName(input.fileName));
    const minted = await ctx.admin.storage
      .from(FILE_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (minted.error || !minted.data?.token) {
      console.error(`[admin] file mint failed: ${minted.error?.message ?? "no token"}`);
      return { ok: false, message: PRODUCT_MESSAGES.generic };
    }
    return { ok: true, path, token: minted.data.token };
  } catch (error) {
    console.error(`[admin] file mint failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
}

/** Create or update a product (all ten form fields + Offer extras). */
export async function saveProduct(input: {
  id?: unknown;
  [key: string]: unknown;
}): Promise<SaveProductResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await saveProductCore(ctx.admin, input);
    if (result.ok) {
      revalidatePath("/admin/products");
      revalidatePath(`/admin/products/${result.productId}`);
    }
    return result;
  } catch (error) {
    console.error(`[admin] save product failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
}

/** Delete — or archive when orders exist (FR-6.5.2). */
export async function deleteProduct(input: {
  id?: unknown;
}): Promise<DeleteProductResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await deleteProductCore(ctx.admin, input?.id);
    if (result.ok) revalidatePath("/admin/products");
    return result;
  } catch (error) {
    console.error(`[admin] delete product failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
}
