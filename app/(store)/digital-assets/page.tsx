import type { Metadata } from "next";
import { CatalogListing } from "@/components/catalog/catalog-listing";
import type { SearchParamsRecord } from "@/lib/catalog";
import { ROOTS } from "@/lib/site";

export const metadata: Metadata = {
  title: ROOTS["digital-assets"].name,
  description: ROOTS["digital-assets"].description,
  alternates: { canonical: ROOTS["digital-assets"].path },
};

export default async function DigitalAssetsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolved = await searchParams;
  return <CatalogListing rootSlug="digital-assets" searchParams={resolved} />;
}
