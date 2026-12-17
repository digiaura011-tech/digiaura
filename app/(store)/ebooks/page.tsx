import type { Metadata } from "next";
import { CatalogListing } from "@/components/catalog/catalog-listing";
import type { SearchParamsRecord } from "@/lib/catalog";
import { ROOTS } from "@/lib/site";

export const metadata: Metadata = {
  title: ROOTS.ebooks.name,
  description: ROOTS.ebooks.description,
  alternates: { canonical: ROOTS.ebooks.path },
};

export default async function EbooksPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolved = await searchParams;
  return <CatalogListing rootSlug="ebooks" searchParams={resolved} />;
}
