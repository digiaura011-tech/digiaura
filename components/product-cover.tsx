import Image from "next/image";
import type { ComponentType, SVGProps } from "react";
import { publicStorageUrl } from "@/lib/storage";
import {
  BookOpenIcon,
  CpuIcon,
  GraduationCapIcon,
  LayoutIcon,
  PackageIcon,
  PaletteIcon,
  SparklesIcon,
  WorkflowIcon,
} from "@/components/ui/icons";

type ProductCoverProps = {
  path: string | null;
  title: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  bucket?: "product-images" | "payment-logos";
  /** Optional category context — styles the generated cover when there is no image. */
  subcategorySlug?: string | null;
  subcategoryName?: string | null;
  rootSlug?: string | null;
  /** Small thumbnails (checkout summary, admin list): icon only, no title. */
  compact?: boolean;
  /**
   * Purely decorative use (listing header fan, mobile buy bar): empty alt and
   * no title text, so product titles never appear outside the real content.
   */
  decorative?: boolean;
};

type CoverTheme = {
  from: string;
  to: string;
  glow: string;
  ink: string;
  chip: string;
  Icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
};

const THEMES = {
  workflow: { from: "#0b3b39", to: "#0f766e", glow: "rgb(45 212 191 / 0.45)", ink: "#ffffff", chip: "rgb(255 255 255 / 0.14)", Icon: WorkflowIcon },
  tool: { from: "#10263f", to: "#1d4f7a", glow: "rgb(56 189 248 / 0.40)", ink: "#ffffff", chip: "rgb(255 255 255 / 0.14)", Icon: CpuIcon },
  learn: { from: "#241a4f", to: "#5b46c9", glow: "rgb(167 139 250 / 0.45)", ink: "#ffffff", chip: "rgb(255 255 255 / 0.14)", Icon: GraduationCapIcon },
  design: { from: "#eef2ff", to: "#c7d2fe", glow: "rgb(124 108 242 / 0.35)", ink: "#1e1b4b", chip: "rgb(30 27 75 / 0.08)", Icon: PaletteIcon },
  template: { from: "#ecfdf5", to: "#bbf7d0", glow: "rgb(16 185 129 / 0.30)", ink: "#064e3b", chip: "rgb(6 78 59 / 0.08)", Icon: LayoutIcon },
  resource: { from: "#fff7e6", to: "#fcd9a0", glow: "rgb(245 181 68 / 0.45)", ink: "#4a2c00", chip: "rgb(74 44 0 / 0.08)", Icon: PackageIcon },
  ebook: { from: "#fff1f0", to: "#fbc8c0", glow: "rgb(244 114 94 / 0.35)", ink: "#4c1d16", chip: "rgb(76 29 22 / 0.08)", Icon: BookOpenIcon },
  neutral: { from: "#f1f0ea", to: "#dcdad0", glow: "rgb(15 118 110 / 0.20)", ink: "#121726", chip: "rgb(18 23 38 / 0.07)", Icon: SparklesIcon },
} satisfies Record<string, CoverTheme>;

/** Maps the data-driven subcategory slug to a visual family. Unknown slugs fall back by root. */
function themeFor(subcategorySlug?: string | null, rootSlug?: string | null): CoverTheme {
  switch (subcategorySlug) {
    case "ai-workflows":
      return THEMES.workflow;
    case "ai-tools":
    case "plugins":
      return THEMES.tool;
    case "courses":
    case "tutorials-guides":
      return THEMES.learn;
    case "templates":
      return THEMES.template;
    case "design-assets":
    case "mockups":
    case "psds":
    case "pngs":
    case "icons":
    case "fonts":
    case "textures":
    case "text-effects":
      return THEMES.design;
    case "other-digital-resources":
      return THEMES.resource;
  }
  if (rootSlug === "ebooks") return THEMES.ebook;
  if (rootSlug === "digital-assets") return THEMES.resource;
  return THEMES.neutral;
}

/**
 * Cover image for catalog cards, offer and product detail. Uses next/image
 * with `unoptimized` (specs.md §2: images are pre-resized ≤ 1200 px WebP at
 * upload; Supabase Storage is the CDN). Without an uploaded image it renders
 * a generated, category-coloured cover (decorative: the title is always
 * shown as real text next to it).
 */
export function ProductCover({
  path,
  title,
  className = "aspect-[4/3]",
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  priority = false,
  bucket = "product-images",
  subcategorySlug,
  subcategoryName,
  rootSlug,
  compact = false,
  decorative = false,
}: ProductCoverProps) {
  if (!path) {
    const theme = themeFor(subcategorySlug, rootSlug);
    const { Icon } = theme;
    return (
      <div
        aria-hidden="true"
        className={`@container relative isolate overflow-hidden ${className}`}
        style={{ background: `linear-gradient(140deg, ${theme.from}, ${theme.to})`, color: theme.ink }}
      >
        <div
          className="absolute -top-1/4 -right-1/4 -z-10 aspect-square w-3/4 rounded-full blur-2xl"
          style={{ background: theme.glow }}
        />
        <div
          className="absolute inset-0 -z-10 opacity-[0.18]"
          style={{
            backgroundImage:
              "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)",
            backgroundSize: "28px 28px",
            maskImage: "radial-gradient(120% 90% at 100% 0%, #000 10%, transparent 70%)",
          }}
        />
        {compact ? (
          <div className="flex h-full items-center justify-center">
            <Icon size={22} />
          </div>
        ) : (
          <>
          {/* Narrow boxes (e.g. 44 px admin thumbnails) fall back to icon-only. */}
          <div className="hidden h-full items-center justify-center @max-[9rem]:flex">
            <Icon size={20} />
          </div>
          <div className="flex h-full flex-col justify-between p-[7cqw] @max-[9rem]:hidden">
            <span
              className="inline-flex w-fit max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-[max(10px,3.2cqw)] font-semibold"
              style={{ background: theme.chip }}
            >
              <Icon size={14} className="shrink-0" />
              {subcategoryName ?? (rootSlug === "ebooks" ? "Ebook" : "Digital product")}
            </span>
            <div className="space-y-[3cqw]">
              <Icon size={36} className="opacity-90" />
              {decorative ? null : (
                <p className="line-clamp-3 font-display text-[max(15px,7.4cqw)] leading-[1.08] font-extrabold tracking-tight">
                  {title}
                </p>
              )}
            </div>
          </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-paper ${className}`}>
      <Image
        src={publicStorageUrl(bucket, path)}
        alt={decorative ? "" : `${title} cover`}
        fill
        sizes={sizes}
        priority={priority}
        unoptimized
        className="object-cover"
      />
    </div>
  );
}
