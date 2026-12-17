import type { MetadataRoute } from "next";
import { getPublishedProductsForSitemap } from "@/lib/catalog-data";
import { PRIMARY_NAV, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** sitemap.xml: the five primary pages + published products (specs.md §3). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();

  const staticEntries: MetadataRoute.Sitemap = PRIMARY_NAV.map((item) => ({
    url: `${base}${item.href === "/" ? "/" : item.href}`,
    changeFrequency: "weekly",
    priority: item.href === "/" ? 1 : 0.8,
  }));

  let products: Array<{ slug: string; created_at: string }> = [];
  try {
    products = await getPublishedProductsForSitemap();
  } catch {
    // Sitemap still serves the five primary pages if the catalog query fails.
    products = [];
  }

  const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
    url: `${base}/product/${product.slug}`,
    lastModified: product.created_at ? new Date(product.created_at) : undefined,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...staticEntries, ...productEntries];
}
