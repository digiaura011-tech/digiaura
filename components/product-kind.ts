import type { ComponentType, SVGProps } from "react";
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

/**
 * Product "type" styling for the product page band, badges and quick facts
 * (template docs/02-design-system.md). Derived only from the real subcategory
 * slug and root category — no stored field.
 */
export type ProductKindStyle = {
  label: string;
  bg: string;
  ink: string;
  accent: string;
  Icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
};

const KINDS = {
  workflow: { label: "AI Workflow", bg: "#DDF3EF", ink: "#0B4F49", accent: "#2DD4BF", Icon: WorkflowIcon },
  tool: { label: "AI Tool", bg: "#E2E9F5", ink: "#1B357D", accent: "#5B7FE0", Icon: CpuIcon },
  ebook: { label: "Ebook", bg: "#F3EBDD", ink: "#5A3D12", accent: "#D9A55B", Icon: BookOpenIcon },
  course: { label: "Course", bg: "#E6E4FB", ink: "#352C8A", accent: "#8B7FF0", Icon: GraduationCapIcon },
  guide: { label: "Guide", bg: "#E6E4FB", ink: "#352C8A", accent: "#8B7FF0", Icon: GraduationCapIcon },
  template: { label: "Template", bg: "#FBE3E1", ink: "#7A2620", accent: "#EE8A80", Icon: LayoutIcon },
  asset: { label: "Design asset", bg: "#E2E9F5", ink: "#1B357D", accent: "#5B7FE0", Icon: PaletteIcon },
  resource: { label: "Digital resource", bg: "#FDF0CF", ink: "#5C4200", accent: "#F5B544", Icon: PackageIcon },
  other: { label: "Digital product", bg: "#E8ECF3", ink: "#253046", accent: "#93A1BD", Icon: SparklesIcon },
} satisfies Record<string, ProductKindStyle>;

export function productKind(subcategorySlug?: string | null, rootSlug?: string | null): ProductKindStyle {
  if (rootSlug === "ebooks") return KINDS.ebook;
  switch (subcategorySlug) {
    case "ai-workflows":
      return KINDS.workflow;
    case "ai-tools":
    case "plugins":
      return KINDS.tool;
    case "courses":
      return KINDS.course;
    case "tutorials-guides":
      return KINDS.guide;
    case "templates":
      return KINDS.template;
    case "design-assets":
    case "mockups":
    case "psds":
    case "pngs":
    case "icons":
    case "fonts":
    case "textures":
    case "text-effects":
      return KINDS.asset;
    case "other-digital-resources":
      return KINDS.resource;
  }
  return rootSlug === "digital-assets" ? KINDS.resource : KINDS.other;
}

/** Whole-number saving computed from the real compare-at price; 0 when none. */
export function savingPercent(price: number, compareAt: number | null | undefined): number {
  if (compareAt === null || compareAt === undefined || !(compareAt > price) || compareAt <= 0) return 0;
  return Math.round(((compareAt - price) / compareAt) * 100);
}
