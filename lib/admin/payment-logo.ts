/**
 * Payment-logo upload helpers (FR-6.7, plan.md M6 T6.9).
 *
 * Same direct-to-storage shape as FR-6.5.1 covers: the browser mints a signed
 * upload URL and PUTs raw bytes to a `staging/` object in the public
 * `payment-logos` bucket; the save action downloads it, re-encodes with the
 * FR-4.8 safety settings (limitInputPixels, concurrency(1), cache(false) —
 * set by importing lib/checkout/image.ts) and writes the final object under
 * `<methodId>/<fresh-uuid>.webp`. Final paths are never reused, so a failed
 * save can never destroy the previously stored logo.
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { sniffImageExtension } from "@/lib/checkout/image";

export const LOGO_BUCKET = "payment-logos";

/** Raw logo cap before processing (the bucket has no limit of its own). */
export const MAX_LOGO_BYTES = 8 * 1024 * 1024;
/** Processed logos are always WebP, quality 80, max this width. */
export const LOGO_MAX_WIDTH = 400;
export const LOGO_OUTPUT_MAX_BYTES = 1024 * 1024;
/** 60 megapixels — same decompression-bomb guard as FR-4.8 proofs. */
export const LOGO_INPUT_PIXELS = 60_000_000;

export const LOGO_EXTENSIONS = ["jpg", "png", "webp"] as const;
export type LogoExt = (typeof LOGO_EXTENSIONS)[number];

const LOGO_MIME_EXT: Record<string, LogoExt> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isLogoExt(value: string): value is LogoExt {
  return (LOGO_EXTENSIONS as readonly string[]).includes(value);
}

/** MIME → storage extension for a logo upload; null when unsupported. */
export function logoExtFromMime(contentType: string): LogoExt | null {
  return LOGO_MIME_EXT[contentType.trim().toLowerCase()] ?? null;
}

// ── Object paths ─────────────────────────────────────────────────────────────

export const LOGO_STAGING_DIR = "staging";

const UUID_SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const STAGING_LOGO_RE = new RegExp(`^${LOGO_STAGING_DIR}/${UUID_SEGMENT}\\.(jpg|png|webp)$`);
const LOGO_OBJECT_RE = new RegExp(`^${UUID_SEGMENT}/${UUID_SEGMENT}\\.webp$`);

/** Fresh staging object for a logo the browser is about to upload. */
export function stagingLogoPath(ext: LogoExt): string {
  return `${LOGO_STAGING_DIR}/${randomUUID()}.${ext}`;
}

/** Server-side guard: only well-formed staging logo objects are processed. */
export function isStagingLogoPath(path: unknown): path is string {
  return typeof path === "string" && STAGING_LOGO_RE.test(path);
}

/** Final logo object: `<methodId>/<fresh-uuid>.webp`. */
export function logoObjectPath(methodId: string): string {
  return `${methodId}/${randomUUID()}.webp`;
}

/** Server-side guard for stored logo paths before removing them. */
export function isLogoObjectPath(path: unknown): path is string {
  return typeof path === "string" && LOGO_OBJECT_RE.test(path);
}

// ── Logo processing (FR-6.7) ────────────────────────────────────────────────

export type LogoProcessResult =
  | { ok: true; data: Buffer }
  | { ok: false; reason: "too_large" | "type_mismatch" | "invalid_image" | "output_too_large" };

/**
 * Re-encode a raw logo to ≤ 400 px wide WebP. sharp auto-orients per EXIF and
 * strips all metadata; `limitInputPixels` blocks decompression bombs.
 */
export async function processLogoImage(
  bytes: Uint8Array,
  expectedExt: LogoExt,
): Promise<LogoProcessResult> {
  if (bytes.byteLength === 0) return { ok: false, reason: "invalid_image" };
  if (bytes.byteLength > MAX_LOGO_BYTES) return { ok: false, reason: "too_large" };
  if (sniffImageExtension(bytes) !== expectedExt) return { ok: false, reason: "type_mismatch" };

  try {
    const output = await sharp(Buffer.from(bytes), {
      limitInputPixels: LOGO_INPUT_PIXELS,
      animated: false,
      failOn: "error",
    })
      .rotate()
      .resize({ width: LOGO_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    if (output.length === 0) return { ok: false, reason: "invalid_image" };
    if (output.length > LOGO_OUTPUT_MAX_BYTES) return { ok: false, reason: "output_too_large" };
    return { ok: true, data: output };
  } catch {
    return { ok: false, reason: "invalid_image" };
  }
}
