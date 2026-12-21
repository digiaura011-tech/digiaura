"use server";

import { revalidatePath } from "next/cache";
import { adminContext } from "@/lib/admin/context";
import {
  deleteMethodCore,
  saveMethodCore,
  type DeleteMethodResult,
  type SaveMethodResult,
} from "@/lib/admin/methods";
import { LOGO_BUCKET, logoExtFromMime, stagingLogoPath } from "@/lib/admin/payment-logo";
import { METHOD_MESSAGES } from "@/lib/validation/method";

/**
 * Payment-method admin server actions (FR-6.7, plan.md M6 T6.9). Thin
 * wrappers: `requireAdmin()` (role + aal2) on every call, then the
 * service-role client. Logo bytes never pass through an action — this only
 * mints a signed upload URL (path-only) and records the path.
 */

export type MintLogoResult = {
  ok: boolean;
  message?: string;
  path?: string;
  token?: string;
};

/** Mint a signed upload URL for a raw logo image (staging object). */
export async function mintMethodLogoUrl(input: {
  contentType?: unknown;
}): Promise<MintLogoResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  const ext =
    typeof input?.contentType === "string" ? logoExtFromMime(input.contentType) : null;
  if (!ext) {
    return { ok: false, message: "Logo must be a JPG, PNG or WebP image." };
  }

  try {
    const path = stagingLogoPath(ext);
    const minted = await ctx.admin.storage
      .from(LOGO_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (minted.error || !minted.data?.token) {
      console.error(`[admin] logo mint failed: ${minted.error?.message ?? "no token"}`);
      return { ok: false, message: METHOD_MESSAGES.generic };
    }
    return { ok: true, path, token: minted.data.token };
  } catch (error) {
    console.error(`[admin] logo mint failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
}

/** Create or update a payment method (name, instructions, logo, sort, active). */
export async function saveMethod(input: {
  id?: unknown;
  [key: string]: unknown;
}): Promise<SaveMethodResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await saveMethodCore(ctx.admin, input);
    if (result.ok) revalidatePath("/admin/payment-methods");
    return result;
  } catch (error) {
    console.error(`[admin] save method failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
}

/** Delete — blocked while orders reference the method (FR-6.7 / FR-6.4). */
export async function deleteMethod(input: {
  id?: unknown;
}): Promise<DeleteMethodResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  try {
    const result = await deleteMethodCore(ctx.admin, input?.id);
    if (result.ok) revalidatePath("/admin/payment-methods");
    return result;
  } catch (error) {
    console.error(`[admin] delete method failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
}
