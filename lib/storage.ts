/**
 * Public Supabase Storage URL helper for the public read buckets
 * (`product-images`, `payment-logos`). Never use for private buckets
 * (`payment-proofs`, `products`) — those require signed URLs server-side.
 */

export type PublicBucket = "product-images" | "payment-logos";

export function publicStorageUrl(bucket: PublicBucket, objectPath: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const clean = objectPath.replace(/^\/+/, "");
  const encoded = clean
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${base}/storage/v1/object/public/${bucket}/${encoded}`;
}
