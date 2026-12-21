/**
 * Product management cores (FR-6.5 / FR-6.5.1–3, plan.md M6 T6.7).
 *
 * Pure module (no `next/cache`, no server-only imports): the thin wrappers in
 * actions/admin/products.ts add `requireAdmin()` + `revalidatePath`, exactly
 * like lib/admin/review.ts. Unit tests exercise the validation/pure helpers;
 * the storage + RPC flows are integration-tested against local Supabase.
 *
 * Upload model (FR-6.5.1): the browser PUTs raw bytes to a `staging/` object
 * via a service-role-minted signed upload URL; this module downloads the
 * staging object, processes it (covers: sharp → ≤1200 px WebP) and moves it
 * to a **fresh** final path under `<productId>/`. Final paths are never
 * reused, so a failed save can never destroy the previously stored cover or
 * file (FR-6.5.3 order snapshots are untouched — we never touch `orders`).
 *
 * Featured offer (FR-2.2): the row write always goes through the
 * `admin_save_product` RPC (migration 0008) so demoting the previous
 * published offer and promoting this one happen in one transaction.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import {
  COVER_BUCKET,
  FILE_BUCKET,
  MAX_FILE_BYTES,
  STAGING_DIR,
  coverExtFromPath,
  coverObjectPath,
  extFromFileName,
  fileObjectPath,
  isStagingCoverPath,
  isStagingFilePath,
  processCoverImage,
  productPrefix,
  sanitizeFileName,
} from "@/lib/admin/product-image";
import {
  PRODUCT_MESSAGES,
  flattenProductErrors,
  parseProductFilters,
  productSchema,
} from "@/lib/validation/product";

export type SaveProductResult =
  | { ok: true; productId: string; message: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type DeleteProductResult = { ok: boolean; message: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ExistingProduct = {
  id: string;
  slug: string;
  cover_image_path: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size_bytes: number | null;
  sort_order: number;
};

function invalid(fieldErrors: Record<string, string>): SaveProductResult {
  return { ok: false, message: PRODUCT_MESSAGES.invalid, fieldErrors };
}

async function removeObjects(
  admin: SupabaseClient,
  bucket: string,
  paths: Array<string | null | undefined>,
): Promise<void> {
  const targets = paths.filter((path): path is string => Boolean(path));
  if (targets.length === 0) return;
  try {
    await admin.storage.from(bucket).remove(targets);
  } catch {
    // Best effort — orphan objects never break the save/delete outcome.
  }
}

/**
 * Best-effort sweep of `<productId>/…` in one bucket: top level plus one
 * level of subdirectories (`covers/`, `files/`).
 */
async function sweepProductBucket(
  admin: SupabaseClient,
  bucket: string,
  prefix: string,
): Promise<void> {
  try {
    const top = await admin.storage.from(bucket).list(prefix, { limit: 100 });
    if (top.error || !top.data) return;
    const paths: string[] = [];
    for (const entry of top.data) {
      const full = `${prefix}${entry.name}`;
      if (entry.id) {
        paths.push(full);
        continue;
      }
      const nested = await admin.storage.from(bucket).list(`${full}/`, { limit: 100 });
      if (nested.error || !nested.data) continue;
      for (const child of nested.data) {
        if (child.id) paths.push(`${full}/${child.name}`);
      }
    }
    if (paths.length > 0) await admin.storage.from(bucket).remove(paths);
  } catch {
    // Best effort.
  }
}

/** Size of a staging file: Storage metadata first, download as fallback. */
async function measureStagingFile(
  admin: SupabaseClient,
  path: string,
): Promise<number> {
  const fileName = path.slice(STAGING_DIR.length + 1);
  const listed = await admin.storage.from(FILE_BUCKET).list(STAGING_DIR, {
    search: fileName,
    limit: 10,
  });
  if (!listed.error && listed.data) {
    const hit = listed.data.find((item) => item.name === fileName);
    const size = Number((hit?.metadata as { size?: number } | null)?.size ?? 0);
    if (Number.isFinite(size) && size > 0) return size;
  }
  const downloaded = await admin.storage.from(FILE_BUCKET).download(path);
  if (downloaded.error || !downloaded.data) return 0;
  return (await downloaded.data.arrayBuffer()).byteLength;
}

/**
 * Create or update a product (FR-6.5). Validates everything first, stages
 * uploads to fresh final paths, then commits via the `admin_save_product`
 * RPC (atomic featured-offer swap). Slug collisions get a numeric suffix
 * (FR-6.5.3) instead of an error or an overwrite.
 */
export async function saveProductCore(
  admin: SupabaseClient,
  raw: unknown,
): Promise<SaveProductResult> {
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) return invalid(flattenProductErrors(parsed.error));
  const data = parsed.data;
  const fieldErrors: Record<string, string> = {};

  // ── Existing product (edit) ────────────────────────────────────────────────
  let existing: ExistingProduct | null = null;
  const rawId = (raw as { id?: unknown })?.id;
  if (rawId !== null && rawId !== undefined && rawId !== "") {
    if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
      return { ok: false, message: PRODUCT_MESSAGES.notFound };
    }
    const loaded = await admin
      .from("products")
      .select(
        "id, slug, cover_image_path, file_path, file_name, file_size_bytes, sort_order",
      )
      .eq("id", rawId)
      .maybeSingle<ExistingProduct>();
    if (loaded.error) {
      console.error(`[admin] product load failed for ${rawId}: ${loaded.error.message}`);
      return { ok: false, message: PRODUCT_MESSAGES.generic };
    }
    if (!loaded.data) return { ok: false, message: PRODUCT_MESSAGES.notFound };
    existing = loaded.data;
  }
  const productId = existing?.id ?? randomUUID();

  // ── Subcategory must belong to the chosen root (FR-6.8 / AC-12) ───────────
  const category = await admin
    .from("categories")
    .select("id, parent_id, name")
    .eq("id", data.categoryId)
    .maybeSingle<{ id: string; parent_id: string | null; name: string }>();
  if (category.error) {
    console.error(`[admin] category lookup failed: ${category.error.message}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
  if (!category.data || !category.data.parent_id) {
    fieldErrors.categoryId = PRODUCT_MESSAGES.notASubcategory;
  } else {
    const root = await admin
      .from("categories")
      .select("id, slug, parent_id")
      .eq("id", category.data.parent_id)
      .maybeSingle<{ id: string; slug: string; parent_id: string | null }>();
    if (root.error) {
      console.error(`[admin] root lookup failed: ${root.error.message}`);
      return { ok: false, message: PRODUCT_MESSAGES.generic };
    }
    if (!root.data || root.data.parent_id !== null || root.data.slug !== data.rootSlug) {
      fieldErrors.rootSlug = PRODUCT_MESSAGES.categoryMismatch;
      fieldErrors.categoryId = PRODUCT_MESSAGES.categoryMismatch;
    }
  }

  // ── Staging uploads: shape-guarded before any storage work ────────────────
  const coverUpload = data.coverUploadPath ? data.coverUploadPath : null;
  const fileUpload = data.fileUploadPath ? data.fileUploadPath : null;
  if (coverUpload && !isStagingCoverPath(coverUpload)) {
    fieldErrors.cover = PRODUCT_MESSAGES.coverUploadInvalid;
  }
  if (fileUpload && !isStagingFilePath(fileUpload)) {
    fieldErrors.file = PRODUCT_MESSAGES.fileUploadInvalid;
  }

  // ── Publishing requires the deliverable file (FR-6.5 field 9) ─────────────
  if (data.status === "published" && !existing?.file_path && !fileUpload) {
    fieldErrors.file = PRODUCT_MESSAGES.fileRequired;
  }

  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  // ── Slug uniqueness → numeric suffix (FR-6.5 field 3) ─────────────────────
  let slug = data.slug;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    let clashQuery = admin.from("products").select("id").eq("slug", slug);
    if (existing) clashQuery = clashQuery.neq("id", existing.id);
    const clash = await clashQuery.maybeSingle<{ id: string }>();
    if (clash.error) {
      console.error(`[admin] slug check failed: ${clash.error.message}`);
      return { ok: false, message: PRODUCT_MESSAGES.generic };
    }
    if (!clash.data) break;
    slug = `${data.slug}-${attempt + 2}`;
    if (attempt === 5) {
      return invalid({ slug: PRODUCT_MESSAGES.slugTaken });
    }
  }

  // ── Stage the cover: download → sharp → fresh final object ────────────────
  let newCoverPath: string | null = null;
  if (coverUpload) {
    const ext = coverExtFromPath(coverUpload);
    if (!ext) return invalid({ cover: PRODUCT_MESSAGES.coverUploadInvalid });

    const downloaded = await admin.storage.from(COVER_BUCKET).download(coverUpload);
    if (downloaded.error || !downloaded.data) {
      return { ok: false, message: PRODUCT_MESSAGES.coverUploadInvalid, fieldErrors: { cover: PRODUCT_MESSAGES.coverUploadInvalid } };
    }
    const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
    const processed = await processCoverImage(bytes, ext);
    if (!processed.ok) {
      const message =
        processed.reason === "too_large" || processed.reason === "output_too_large"
          ? PRODUCT_MESSAGES.coverTooLarge
          : PRODUCT_MESSAGES.coverInvalid;
      return { ok: false, message, fieldErrors: { cover: message } };
    }
    newCoverPath = coverObjectPath(productId);
    const uploaded = await admin.storage.from(COVER_BUCKET).upload(newCoverPath, processed.data, {
      contentType: "image/webp",
      cacheControl: "public, max-age=31536000, immutable",
      upsert: false,
    });
    if (uploaded.error) {
      console.error(`[admin] cover upload failed: ${uploaded.error.message}`);
      return { ok: false, message: PRODUCT_MESSAGES.coverFailed, fieldErrors: { cover: PRODUCT_MESSAGES.coverFailed } };
    }
  }

  // ── Stage the deliverable file: measure, then move to a fresh object ──────
  let newFile: { path: string; name: string; size: number } | null = null;
  if (fileUpload) {
    const size = await measureStagingFile(admin, fileUpload);
    if (size <= 0) return { ok: false, message: PRODUCT_MESSAGES.fileEmpty, fieldErrors: { file: PRODUCT_MESSAGES.fileEmpty } };
    if (size > MAX_FILE_BYTES) return { ok: false, message: PRODUCT_MESSAGES.fileTooLarge, fieldErrors: { file: PRODUCT_MESSAGES.fileTooLarge } };

    const ext = extFromFileName(data.fileName || fileUpload);
    const destination = fileObjectPath(productId, ext);
    const moved = await admin.storage.from(FILE_BUCKET).move(fileUpload, destination);
    if (moved.error) {
      console.error(`[admin] file move failed: ${moved.error.message}`);
      return { ok: false, message: PRODUCT_MESSAGES.fileMoveFailed, fieldErrors: { file: PRODUCT_MESSAGES.fileMoveFailed } };
    }
    const displayName =
      data.fileName && data.fileName.trim()
        ? sanitizeFileName(data.fileName)
        : sanitizeFileName(`download.${ext}`);
    newFile = { path: destination, name: displayName, size };
  }

  // ── Commit via RPC (atomic featured-offer swap, FR-2.2) ───────────────────
  const rpcArgs = {
    p_id: productId,
    p_category_id: data.categoryId,
    p_title: data.title,
    p_slug: slug,
    p_tagline: data.tagline,
    p_description: data.description.trim() ? data.description : null,
    p_price_usd: data.priceUsd,
    p_compare_at_price_usd: data.compareAtUsd || null,
    p_is_featured_offer: data.isFeaturedOffer,
    p_status: data.status,
    p_cover_image_path: newCoverPath ?? existing?.cover_image_path ?? null,
    p_file_path: newFile?.path ?? existing?.file_path ?? null,
    p_file_name: newFile?.name ?? existing?.file_name ?? null,
    p_file_size_bytes: newFile?.size ?? existing?.file_size_bytes ?? null,
    p_sort_order: existing?.sort_order ?? 0,
  };

  let rpc = await admin.rpc("admin_save_product", rpcArgs);
  // Concurrent slug race: retry a few times with a deeper numeric suffix.
  let slugRetries = 0;
  while (
    rpc.error &&
    rpc.error.code === "23505" &&
    rpc.error.message.includes("products_slug_key") &&
    slugRetries < 3
  ) {
    slugRetries += 1;
    rpc = await admin.rpc("admin_save_product", {
      ...rpcArgs,
      p_slug: `${rpcArgs.p_slug}-${slugRetries + 1}`,
    });
  }

  if (rpc.error) {
    const message = rpc.error.message.includes("products_one_featured_offer")
      ? PRODUCT_MESSAGES.featuredRace
      : rpc.error.code === "23505"
        ? PRODUCT_MESSAGES.slugTaken
        : PRODUCT_MESSAGES.generic;
    // Roll the staged objects back; the staging cover/file stay uploadable so
    // the admin can simply press Save again.
    await removeObjects(admin, COVER_BUCKET, [newCoverPath]);
    if (newFile) {
      try {
        await admin.storage.from(FILE_BUCKET).move(newFile.path, fileUpload as string);
      } catch {
        await removeObjects(admin, FILE_BUCKET, [newFile.path]);
      }
    }
    console.error(`[admin] product save failed: ${rpc.error.message}`);
    return {
      ok: false,
      message,
      fieldErrors: message === PRODUCT_MESSAGES.slugTaken ? { slug: message } : undefined,
    };
  }

  // ── Post-commit cleanup: staging + the replaced cover/file ────────────────
  await removeObjects(admin, COVER_BUCKET, [coverUpload]);
  if (newCoverPath && existing?.cover_image_path && existing.cover_image_path !== newCoverPath) {
    await removeObjects(admin, COVER_BUCKET, [existing.cover_image_path]);
  }
  if (newFile && existing?.file_path && existing.file_path !== newFile.path) {
    await removeObjects(admin, FILE_BUCKET, [existing.file_path]);
  }

  const suffixNote =
    slug !== data.slug ? ` Saved as “${slug}” — the original slug was taken.` : "";
  const message =
    (data.status === "published" ? PRODUCT_MESSAGES.savedPublished : PRODUCT_MESSAGES.savedDraft) +
    suffixNote;
  return { ok: true, productId, message };
}

/**
 * Delete a product — or archive it when orders reference it (FR-6.5.2:
 * history and download links must survive). A single UPDATE flips status and
 * the featured flag together, so archiving can never leave a stale offer.
 */
export async function deleteProductCore(
  admin: SupabaseClient,
  rawId: unknown,
): Promise<DeleteProductResult> {
  if (typeof rawId !== "string" || !UUID_PATTERN.test(rawId)) {
    return { ok: false, message: PRODUCT_MESSAGES.notFound };
  }

  const loaded = await admin
    .from("products")
    .select("id, title")
    .eq("id", rawId)
    .maybeSingle<{ id: string; title: string }>();
  if (loaded.error) {
    console.error(`[admin] product load failed for ${rawId}: ${loaded.error.message}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
  if (!loaded.data) return { ok: false, message: PRODUCT_MESSAGES.notFound };
  const title = loaded.data.title;

  const orders = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("product_id", rawId);
  if (orders.error) {
    console.error(`[admin] order count failed for ${rawId}: ${orders.error.message}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
  const orderCount = orders.count ?? 0;

  if (orderCount > 0) {
    return archiveProduct(admin, rawId, title, orderCount);
  }

  const removed = await admin
    .from("products")
    .delete()
    .eq("id", rawId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (removed.error) {
    // 23503: an order slipped in between the count and the delete — archive.
    if (removed.error.code === "23503") {
      return archiveProduct(admin, rawId, title, orderCount + 1);
    }
    console.error(`[admin] product delete failed for ${rawId}: ${removed.error.message}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
  if (!removed.data) return { ok: false, message: PRODUCT_MESSAGES.notFound };

  // Storage sweep is best-effort; the row is already gone either way.
  await sweepProductBucket(admin, COVER_BUCKET, productPrefix(rawId));
  await sweepProductBucket(admin, FILE_BUCKET, productPrefix(rawId));

  return { ok: true, message: `“${title}” deleted.` };
}

async function archiveProduct(
  admin: SupabaseClient,
  productId: string,
  title: string,
  orderCount: number,
): Promise<DeleteProductResult> {
  const archived = await admin
    .from("products")
    .update({ status: "archived", is_featured_offer: false, updated_at: new Date().toISOString() })
    .eq("id", productId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (archived.error || !archived.data) {
    console.error(`[admin] product archive failed for ${productId}: ${archived.error?.message ?? "no row"}`);
    return { ok: false, message: PRODUCT_MESSAGES.generic };
  }
  return {
    ok: true,
    message: `“${title}” archived — it has ${orderCount} order${orderCount === 1 ? "" : "s"}, so it stays for history and download links.`,
  };
}

// ── List-page helpers (pure) ─────────────────────────────────────────────────

export type ProductStatusBadge = { label: string; className: string };

export const PRODUCT_STATUS_BADGES: Record<string, ProductStatusBadge> = {
  draft: { label: "Draft", className: "bg-stone-200 text-stone-700" },
  published: { label: "Published", className: "bg-emerald-100 text-emerald-800" },
  archived: { label: "Archived", className: "bg-amber-100 text-amber-800" },
};

export { parseProductFilters };

/** `1.2 MB` / `48 KB` style label for the admin UI. */
export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
