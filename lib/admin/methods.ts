/**
 * Payment-method management cores (FR-6.7, plan.md M6 T6.9).
 *
 * Pure module (no `next/cache`, no server-only imports) — the wrappers in
 * actions/admin/methods.ts add `requireAdmin()` + `revalidatePath`, same
 * pattern as lib/admin/categories.ts.
 *
 * Upload model mirrors FR-6.5.1: the browser PUTs the raw logo to a
 * `staging/` object via a service-role-minted signed upload URL; this module
 * downloads it, re-encodes to ≤ 400 px WebP and writes a **fresh** final
 * path `<methodId>/<uuid>.webp` (never reused — a failed save keeps the old
 * logo). Delete is blocked while any order references the method
 * (`orders.payment_method_id` FK, NO ACTION) because order history must keep
 * the payment-method snapshot.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import {
  LOGO_BUCKET,
  isLogoExt,
  isLogoObjectPath,
  isStagingLogoPath,
  logoObjectPath,
  processLogoImage,
} from "@/lib/admin/payment-logo";
import {
  METHOD_MESSAGES,
  flattenMethodErrors,
  methodSchema,
} from "@/lib/validation/method";

export type SaveMethodResult =
  | { ok: true; methodId: string; message: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type DeleteMethodResult = { ok: boolean; message: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ExistingMethod = {
  id: string;
  name: string;
  logo_path: string | null;
};

function invalid(fieldErrors: Record<string, string>): SaveMethodResult {
  return { ok: false, message: METHOD_MESSAGES.invalid, fieldErrors };
}

async function removeObjects(
  admin: SupabaseClient,
  paths: Array<string | null | undefined>,
): Promise<void> {
  const targets = paths.filter((path): path is string => Boolean(path));
  if (targets.length === 0) return;
  try {
    await admin.storage.from(LOGO_BUCKET).remove(targets);
  } catch {
    // Best effort — orphan objects never break the outcome.
  }
}

/**
 * Create or update a payment method (FR-6.7). Validates first, stages the
 * logo to a fresh final path, then writes the row; the replaced or removed
 * logo object is only deleted after the row write succeeded.
 */
export async function saveMethodCore(
  admin: SupabaseClient,
  raw: unknown,
): Promise<SaveMethodResult> {
  const parsed = methodSchema.safeParse(raw);
  if (!parsed.success) return invalid(flattenMethodErrors(parsed.error));
  const data = parsed.data;

  // ── Existing method (edit) ────────────────────────────────────────────────
  let existing: ExistingMethod | null = null;
  const rawId = (raw as { id?: unknown })?.id;
  if (rawId !== null && rawId !== undefined && rawId !== "") {
    if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
      return { ok: false, message: METHOD_MESSAGES.notFound };
    }
    const loaded = await admin
      .from("payment_methods")
      .select("id, name, logo_path")
      .eq("id", rawId)
      .maybeSingle<ExistingMethod>();
    if (loaded.error) {
      console.error(`[admin] method load failed for ${rawId}: ${loaded.error.message}`);
      return { ok: false, message: METHOD_MESSAGES.generic };
    }
    if (!loaded.data) return { ok: false, message: METHOD_MESSAGES.notFound };
    existing = loaded.data;
  }
  const methodId = existing?.id ?? randomUUID();

  // ── Staging logo: shape-guarded before any storage work ───────────────────
  const logoUpload = data.logoUploadPath ? data.logoUploadPath : null;
  if (logoUpload && !isStagingLogoPath(logoUpload)) {
    return invalid({ logo: METHOD_MESSAGES.logoUploadInvalid });
  }
  const dropLogo = Boolean(data.removeLogo) && !logoUpload;

  // ── Process the logo: download → sharp → fresh final object ───────────────
  let newLogoPath: string | null = null;
  if (logoUpload) {
    const ext = logoUpload.slice(logoUpload.lastIndexOf(".") + 1).toLowerCase();
    if (!isLogoExt(ext)) {
      return invalid({ logo: METHOD_MESSAGES.logoInvalid });
    }
    const downloaded = await admin.storage.from(LOGO_BUCKET).download(logoUpload);
    if (downloaded.error || !downloaded.data) {
      return {
        ok: false,
        message: METHOD_MESSAGES.logoUploadInvalid,
        fieldErrors: { logo: METHOD_MESSAGES.logoUploadInvalid },
      };
    }
    const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
    const processed = await processLogoImage(bytes, ext);
    if (!processed.ok) {
      const message =
        processed.reason === "too_large" || processed.reason === "output_too_large"
          ? METHOD_MESSAGES.logoTooLarge
          : processed.reason === "type_mismatch"
            ? METHOD_MESSAGES.logoInvalid
            : METHOD_MESSAGES.logoFailed;
      return { ok: false, message, fieldErrors: { logo: message } };
    }
    newLogoPath = logoObjectPath(methodId);
    const uploaded = await admin.storage.from(LOGO_BUCKET).upload(newLogoPath, processed.data, {
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000, immutable",
      upsert: false,
    });
    if (uploaded.error) {
      console.error(`[admin] logo upload failed: ${uploaded.error.message}`);
      return {
        ok: false,
        message: METHOD_MESSAGES.logoFailed,
        fieldErrors: { logo: METHOD_MESSAGES.logoFailed },
      };
    }
  }

  // ── Row write ─────────────────────────────────────────────────────────────
  const logoPath = newLogoPath ?? (dropLogo ? null : existing?.logo_path ?? null);
  const fields = {
    name: data.name,
    instructions: data.instructions,
    sort_order: data.sortOrder,
    active: data.active,
    logo_path: logoPath,
  };

  let saved: { id: string } | null;
  if (existing) {
    const updated = await admin
      .from("payment_methods")
      .update(fields)
      .eq("id", existing.id)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (updated.error) {
      console.error(`[admin] method update failed: ${updated.error.message}`);
      if (newLogoPath) await removeObjects(admin, [newLogoPath]);
      return { ok: false, message: METHOD_MESSAGES.generic };
    }
    saved = updated.data;
  } else {
    const inserted = await admin
      .from("payment_methods")
      .insert({ id: methodId, ...fields })
      .select("id")
      .maybeSingle<{ id: string }>();
    if (inserted.error) {
      console.error(`[admin] method insert failed: ${inserted.error.message}`);
      if (newLogoPath) await removeObjects(admin, [newLogoPath]);
      return { ok: false, message: METHOD_MESSAGES.generic };
    }
    saved = inserted.data;
  }
  if (!saved) {
    if (newLogoPath) await removeObjects(admin, [newLogoPath]);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }

  // ── Post-commit cleanup: staging + the replaced/removed logo ──────────────
  await removeObjects(admin, [logoUpload]);
  if (
    existing?.logo_path &&
    existing.logo_path !== logoPath &&
    isLogoObjectPath(existing.logo_path)
  ) {
    await removeObjects(admin, [existing.logo_path]);
  }

  return {
    ok: true,
    methodId: saved.id,
    message: existing ? METHOD_MESSAGES.updated : METHOD_MESSAGES.created,
  };
}

/**
 * Delete a payment method — blocked while orders reference it (the FK has NO
 * ACTION, so history and the admin order view keep their snapshot). The UI
 * shows the same guard; this is the authoritative check.
 */
export async function deleteMethodCore(
  admin: SupabaseClient,
  rawId: unknown,
): Promise<DeleteMethodResult> {
  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
    return { ok: false, message: METHOD_MESSAGES.notFound };
  }

  const loaded = await admin
    .from("payment_methods")
    .select("id, name, logo_path")
    .eq("id", rawId)
    .maybeSingle<ExistingMethod>();
  if (loaded.error) {
    console.error(`[admin] method load failed for ${rawId}: ${loaded.error.message}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
  if (!loaded.data) return { ok: false, message: METHOD_MESSAGES.notFound };
  const { name, logo_path: logoPath } = loaded.data;

  const orders = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("payment_method_id", rawId);
  if (orders.error) {
    console.error(`[admin] order count failed for ${rawId}: ${orders.error.message}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
  const orderCount = orders.count ?? 0;
  if (orderCount > 0) {
    return { ok: false, message: METHOD_MESSAGES.hasOrders(name, orderCount) };
  }

  const removed = await admin
    .from("payment_methods")
    .delete()
    .eq("id", rawId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (removed.error) {
    // 23503: an order slipped in between the count and the delete.
    if (removed.error.code === "23503") {
      return { ok: false, message: METHOD_MESSAGES.deleteBlocked(name) };
    }
    console.error(`[admin] method delete failed for ${rawId}: ${removed.error.message}`);
    return { ok: false, message: METHOD_MESSAGES.generic };
  }
  if (!removed.data) return { ok: false, message: METHOD_MESSAGES.notFound };

  if (logoPath && isLogoObjectPath(logoPath)) {
    await removeObjects(admin, [logoPath]);
  }

  return { ok: true, message: METHOD_MESSAGES.deleted };
}
