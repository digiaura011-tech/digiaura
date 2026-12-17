import sharp from "sharp";

/**
 * Payment-proof image validation and sanitization (FR-4.8, T3.9).
 *
 *  - Magic-byte sniffing (JPEG / PNG / WebP) — never trust MIME or extension.
 *  - sharp re-encode strips EXIF/metadata (and auto-orients per EXIF before
 *    stripping), with `sharp.concurrency(1)`, `sharp.cache(false)` and a
 *    `limitInputPixels` decompression-bomb guard (1 vCPU / 1 GB Hostinger plan).
 *
 * The module is safe to import from server code and tsx integration tests.
 */

sharp.concurrency(1);
sharp.cache(false);

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
/** 60 megapixels: accepts large phone screenshots/photos, blocks bombs. */
export const MAX_PROOF_INPUT_PIXELS = 60_000_000;

export const PROOF_EXTENSIONS = ["jpg", "png", "webp"] as const;
export type ProofExt = (typeof PROOF_EXTENSIONS)[number];
export type ProofContentType = "image/jpeg" | "image/png" | "image/webp";

export const PROOF_CONTENT_TYPE: Record<ProofExt, ProofContentType> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function isProofExt(value: string): value is ProofExt {
  return (PROOF_EXTENSIONS as readonly string[]).includes(value);
}

/** Bucket-relative object path for an order's payment proof (deterministic). */
export function proofObjectPath(orderId: string, ext: ProofExt): string {
  return `${orderId}/proof.${ext}`;
}

/** Returns the extension when `path` is exactly this order's proof object. */
export function extFromProofPath(orderId: string, path: string): ProofExt | null {
  for (const ext of PROOF_EXTENSIONS) {
    if (path === proofObjectPath(orderId, ext)) return ext;
  }
  return null;
}

export function sniffImageExtension(bytes: Uint8Array): ProofExt | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (
    bytes.length >= pngSignature.length &&
    pngSignature.every((value, index) => bytes[index] === value)
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export type SanitizedProof =
  | { ok: true; data: Uint8Array; contentType: ProofContentType; ext: ProofExt }
  | { ok: false; reason: "empty" | "too_large" | "type_mismatch" | "invalid_image" | "output_too_large" };

export async function sanitizeProofImage(
  input: Uint8Array,
  expectedExt: ProofExt,
): Promise<SanitizedProof> {
  if (input.length === 0) return { ok: false, reason: "empty" };
  if (input.length > MAX_PROOF_BYTES) return { ok: false, reason: "too_large" };
  if (sniffImageExtension(input) !== expectedExt) {
    return { ok: false, reason: "type_mismatch" };
  }

  try {
    let pipeline = sharp(Buffer.from(input), {
      limitInputPixels: MAX_PROOF_INPUT_PIXELS,
      animated: false,
      failOn: "error",
    }).rotate();

    if (expectedExt === "jpg") {
      pipeline = pipeline.jpeg({ quality: 90, progressive: true });
    } else if (expectedExt === "png") {
      pipeline = pipeline.png({ compressionLevel: 9 });
    } else {
      pipeline = pipeline.webp({ quality: 90 });
    }

    const output = await pipeline.toBuffer();
    if (output.length === 0) return { ok: false, reason: "invalid_image" };
    if (output.length > MAX_PROOF_BYTES) return { ok: false, reason: "output_too_large" };

    return {
      ok: true,
      data: output,
      contentType: PROOF_CONTENT_TYPE[expectedExt],
      ext: expectedExt,
    };
  } catch {
    return { ok: false, reason: "invalid_image" };
  }
}
