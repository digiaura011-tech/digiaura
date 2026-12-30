import type { Metadata } from "next";
import { SearchListing } from "@/components/catalog/catalog-listing";
import type { SearchParamsRecord } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Search",
  description: "Search across Digital Assets and Ebooks.",
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolved = await searchParams;
  return <SearchListing searchParams={resolved} />;
}
