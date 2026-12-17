import Image from "next/image";
import { publicStorageUrl } from "@/lib/storage";

type ProductCoverProps = {
  path: string | null;
  title: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  bucket?: "product-images" | "payment-logos";
};

/**
 * Cover image for catalog cards, offer and product detail. Uses next/image
 * with `unoptimized` (specs.md §2: images are pre-resized ≤ 1200 px WebP at
 * upload; Supabase Storage is the CDN). Falls back to a branded placeholder
 * when a product has no cover image.
 */
export function ProductCover({
  path,
  title,
  className = "aspect-[4/3]",
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  priority = false,
  bucket = "product-images",
}: ProductCoverProps) {
  if (!path) {
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center overflow-hidden bg-gradient-to-br from-stone-200 via-amber-100 to-stone-100 ${className}`}
      >
        <span className="text-4xl font-semibold tracking-tight text-stone-400">
          {title.trim().charAt(0).toUpperCase() || "D"}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-stone-100 ${className}`}>
      <Image
        src={publicStorageUrl(bucket, path)}
        alt={`${title} cover`}
        fill
        sizes={sizes}
        priority={priority}
        unoptimized
        className="object-cover"
      />
    </div>
  );
}
