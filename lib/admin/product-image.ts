/**
 * Admin product upload helpers (FR-6.5.1, plan.md M6 T6.7).
 *
 * Direct-to-storage flow (same shape as FR-4.8 order proofs): the browser
 * mints a signed upload URL and PUTs the raw bytes to a **staging** object;
 * the save action (server side) downloads it, runs sharp with the FR-4.8
 * safety settings (limitInputPixels, concurrency(1), cache(false) — set by
 * importing lib/checkout/image.ts) and writes the final object. File bytes
 * never pass through a server action.
 *
 * Final objects get a fresh uuid segment per save so a failed save can never
 * destroy the previously stored cover/file (the old object is only removed
 * after the database write succeeded).
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { sniffImageExtension } from "@/lib/checkout/image";

export const COVER_BUCKET = "product-images";
export const FILE_BUCKET = "products";

/** Raw cover cap before processing (bucket has no limit of its own). */
export const MAX_COVER_BYTES = 8 * 1024 * 1024;
/** Processed covers are always WebP, quality 82, max this width (FR-6.5.1). */
export const COVER_MAX_WIDTH = 1200;
export const COVER_OUTPUT_MAX_BYTES = 4 * 1024 * 1024;
/** 60 megapixels — same decompression-bomb guard as FR-4.8 proofs. */
export const COVER_INPUT_PIXELS = 60_000_000;
/** Mirrors the `products` bucket `file_size_limit` (0003_storage.sql). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const COVER_EXTENSIONS = ["jpg", "png", "webp"] as const;
export type CoverExt = (typeof COVER_EXTENSIONS)[number];

const COVER_MIME_EXT: Record<string, CoverExt> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isCoverExt(value: string): value is CoverExt {
  return (COVER_EXTENSIONS as readonly string[]).includes(value);
}

/** MIME → storage extension for a cover upload; null when unsupported. */
export function coverExtFromMime(contentType: string): CoverExt | null {
  return COVER_MIME_EXT[contentType.trim().toLowerCase()] ?? null;
}

// ── Object paths ─────────────────────────────────────────────────────────────

export const STAGING_DIR = "staging";

const UUID_SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const STAGING_COVER_RE = new RegExp(`^${STAGING_DIR}/${UUID_SEGMENT}\\.(jpg|png|webp)$`);
const STAGING_FILE_RE = new RegExp(`^${STAGING_DIR}/${UUID_SEGMENT}\\.[a-z0-9]{1,8}$`);

/** Fresh staging object for a cover the browser is about to upload. */
export function stagingCoverPath(ext: CoverExt): string {
  return `${STAGING_DIR}/${randomUUID()}.${ext}`;
}

/** Fresh staging object for a deliverable file the browser is about to upload. */
export function stagingFilePath(ext: string): string {
  return `${STAGING_DIR}/${randomUUID()}.${ext}`;
}

/** Server-side guard: only well-formed staging cover objects are processed. */
export function isStagingCoverPath(path: unknown): path is string {
  return typeof path === "string" && STAGING_COVER_RE.test(path);
}

/** Server-side guard: only well-formed staging file objects are processed. */
export function isStagingFilePath(path: unknown): path is string {
  return typeof path === "string" && STAGING_FILE_RE.test(path);
}

export function coverExtFromPath(path: string): CoverExt | null {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return isCoverExt(ext) ? ext : null;
}

/** Final cover object: `<productId>/covers/<fresh-uuid>.webp`. */
export function coverObjectPath(productId: string): string {
  return `${productId}/covers/${randomUUID()}.webp`;
}

/** Final deliverable object: `<productId>/files/<fresh-uuid>.<ext>`. */
export function fileObjectPath(productId: string, ext: string): string {
  return `${productId}/files/${randomUUID()}.${ext}`;
}

/** Everything stored for one product lives under this prefix (delete sweeps it). */
export function productPrefix(productId: string): string {
  return `${productId}/`;
}

/** Lowercased extension from a file name; `bin` when there is none. */
export function extFromFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : "bin";
}

/**
 * Display name for `Content-Disposition`: strips path separators and control
 * characters, keeps the rest, bounded to 200 chars.
 */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, 200);
  return cleaned.length > 0 ? cleaned : "download";
}

// ── Cover processing (FR-6.5.1) ──────────────────────────────────────────────

export type CoverProcessResult =
  | { ok: true; data: Buffer }
  | { ok: false; reason: "too_large" | "type_mismatch" | "invalid_image" | "output_too_large" };

/**
 * Re-encode a raw cover to ≤ 1200 px wide WebP. sharp auto-orients per EXIF
 * and strips all metadata; `limitInputPixels` blocks decompression bombs.
 */
export async function processCoverImage(
  bytes: Uint8Array,
  expectedExt: CoverExt,
): Promise<CoverProcessResult> {
  if (bytes.byteLength === 0) return { ok: false, reason: "invalid_image" };
  if (bytes.byteLength > MAX_COVER_BYTES) return { ok: false, reason: "too_large" };
  if (sniffImageExtension(bytes) !== expectedExt) return { ok: false, reason: "type_mismatch" };

  try {
    const output = await sharp(Buffer.from(bytes), {
      limitInputPixels: COVER_INPUT_PIXELS,
      animated: false,
      failOn: "error",
    })
      .rotate()
      .resize({ width: COVER_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    if (output.length === 0) return { ok: false, reason: "invalid_image" };
    if (output.length > COVER_OUTPUT_MAX_BYTES) return { ok: false, reason: "output_too_large" };
    return { ok: true, data: output };
  } catch {
    return { ok: false, reason: "invalid_image" };
  }
}
