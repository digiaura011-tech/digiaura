import type { ComponentType, SVGProps } from "react";
import {
  BookOpenIcon,
  GraduationCapIcon,
  LayersIcon,
  LayoutIcon,
  PackageIcon,
  PaletteIcon,
  WorkflowIcon,
} from "@/components/ui/icons";

/**
 * Product "kind" for the Home design (type badge label + colours), derived
 * from the real subcategory slug — the same families as the design template.
 */
export type ProductKind = "workflow" | "ebook" | "course" | "template" | "asset" | "bundle" | "other";

type Icon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

export const KIND_STYLE: Record<ProductKind, { ink: string; accent: string; Icon: Icon; label: string }> = {
  workflow: { ink: "#0B4F49", accent: "#2DD4BF", Icon: WorkflowIcon, label: "AI Workflow" },
  ebook: { ink: "#5A3D12", accent: "#D9A55B", Icon: BookOpenIcon, label: "Ebook" },
  course: { ink: "#352C8A", accent: "#8B7FF0", Icon: GraduationCapIcon, label: "Course" },
  template: { ink: "#7A2620", accent: "#EE8A80", Icon: LayoutIcon, label: "Template" },
  asset: { ink: "#1B357D", accent: "#5B7FE0", Icon: PaletteIcon, label: "Design asset" },
  bundle: { ink: "#5C4200", accent: "#F5B544", Icon: PackageIcon, label: "Bundle" },
  other: { ink: "#253046", accent: "#93A1BD", Icon: LayersIcon, label: "Resource" },
};

const DESIGN_SLUGS = new Set(["design-assets", "mockups", "psds", "pngs", "icons", "fonts", "textures", "text-effects"]);

export function kindOf(p: {
  subcategory_slug: string;
  root_category_slug: string;
  compare_at_price_usd: number | null;
  price_usd: number;
}): ProductKind {
  if (p.root_category_slug === "ebooks") return "ebook";
  const s = p.subcategory_slug;
  if (s === "ai-workflows") return "workflow";
  if (s === "courses" || s === "tutorials-guides") return "course";
  if (s === "templates") return "template";
  if (DESIGN_SLUGS.has(s)) return "asset";
  if (s === "other-digital-resources" && p.compare_at_price_usd !== null && p.compare_at_price_usd > p.price_usd) {
    return "bundle";
  }
  return "other";
}
