/**
 * Site-wide constants and primary navigation (specs.md §3).
 *
 * Nav labels are fixed in code — exactly five items in this order. Category
 * names in the database never drive the primary navigation.
 */

export const SITE_NAME = "DG AURA";
/** Short brand line from the design template (footer, Home "Why DG AURA"). */
export const BRAND_LINE = "Practical digital products, without the fluff.";
export const SITE_TAGLINE = "Digital assets and ebooks for creators and small teams.";
export const SUPPORT_EMAIL = "digiaura011@gmail.com";
export const SUPPORT_RESPONSE_NOTE = "We usually reply within 1 business day (Mon–Fri).";

export const PRIMARY_NAV = [
  { label: "Home", href: "/" },
  { label: "Digital Assets", href: "/digital-assets" },
  { label: "Ebooks", href: "/ebooks" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
] as const;

export const LEGAL_LINKS = [
  { label: "Terms", href: "/terms" },
  { label: "Privacy", href: "/privacy" },
  { label: "Refund Policy", href: "/refund-policy" },
] as const;

export const ROOT_SLUGS = ["digital-assets", "ebooks"] as const;
export type RootSlug = (typeof ROOT_SLUGS)[number];

export const ROOTS: Record<
  RootSlug,
  {
    slug: RootSlug;
    name: string;
    path: string;
    eyebrow: string;
    description: string;
  }
> = {
  "digital-assets": {
    slug: "digital-assets",
    name: "Digital Assets",
    path: "/digital-assets",
    eyebrow: "Downloadable resources",
    description:
      "Ready-to-use digital products: design assets, templates, tools, workflows, courses and more — each delivered as a downloadable file.",
  },
  ebooks: {
    slug: "ebooks",
    name: "Ebooks",
    path: "/ebooks",
    eyebrow: "Practical reading",
    description:
      "Practical ebooks for creators, freelancers and small teams — written to be useful right away and delivered as downloadable files.",
  },
};

export function isRootSlug(value: string): value is RootSlug {
  return (ROOT_SLUGS as readonly string[]).includes(value);
}

/** robots metadata for protected/private routes (specs.md §3). */
export const NOINDEX_ROBOTS = { index: false, follow: false } as const;

export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || "https://digiaura.digital";
  return raw.replace(/\/+$/, "");
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Exact two-decimal USD amount (FR-4 S8): every amount shown on checkout says
 * `$XX.00`, never a rounded integer, so the bank-transfer instruction matches
 * the snapshotted order amount_usd exactly.
 */
export function formatUsdExact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** The single approved 24-hour wording (FR-7.2, M8). */
export const DELIVERY_WORDING = "Delivery within 24 hours of your order.";
