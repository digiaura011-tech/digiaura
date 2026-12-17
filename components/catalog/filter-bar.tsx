"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import {
  CATALOG_SORTS,
  MAX_SEARCH_LENGTH,
  SORT_LABELS,
  type CatalogFilters,
} from "@/lib/catalog";
import type { SubcategoryOption } from "@/lib/catalog-data";

type FilterBarProps = {
  action: string;
  filters: CatalogFilters;
  subcategories: SubcategoryOption[];
  activeSubcategory?: string;
};

/**
 * URL-driven catalog filter bar (specs.md FR-1.3–1.8). The form is a plain GET
 * form (works without JS) enhanced with client-side navigation so search,
 * subcategory, price range and sort all live in the query string.
 */
export function FilterBar({ action, filters, subcategories, activeSubcategory }: FilterBarProps) {
  const router = useRouter();

  function buildDestination(form: HTMLFormElement): string {
    const data = new FormData(form);
    const params = new URLSearchParams();

    const q = String(data.get("q") ?? "").trim();
    if (q) params.set("q", q);

    const subcategory = String(data.get("subcategory") ?? "");
    if (subcategory) params.set("subcategory", subcategory);

    const min = String(data.get("min") ?? "").trim();
    if (min) params.set("min", min);

    const max = String(data.get("max") ?? "").trim();
    if (max) params.set("max", max);

    const sort = String(data.get("sort") ?? "newest");
    if (sort && sort !== "newest") params.set("sort", sort);

    const queryString = params.toString();
    return queryString ? `${action}?${queryString}` : action;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(buildDestination(event.currentTarget));
  }

  return (
    <form
      method="get"
      action={action}
      onSubmit={handleSubmit}
      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5"
      aria-label="Filter products"
    >
      <div className="grid gap-4 md:grid-cols-12">
        <div className="flex flex-col gap-1.5 md:col-span-4">
          <label htmlFor="catalog-q" className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Search
          </label>
          <input
            id="catalog-q"
            name="q"
            type="search"
            maxLength={MAX_SEARCH_LENGTH}
            defaultValue={filters.q}
            placeholder="Search title, tagline or description"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-3">
          <label htmlFor="catalog-subcategory" className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Subcategory
          </label>
          <select
            id="catalog-subcategory"
            name="subcategory"
            defaultValue={activeSubcategory ?? ""}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          >
            <option value="">All subcategories</option>
            {subcategories.map((subcategory) => (
              <option key={subcategory.id} value={subcategory.slug}>
                {subcategory.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label htmlFor="catalog-min" className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Min (USD)
          </label>
          <input
            id="catalog-min"
            name="min"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            defaultValue={filters.min ?? ""}
            placeholder="0"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label htmlFor="catalog-max" className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Max (USD)
          </label>
          <input
            id="catalog-max"
            name="max"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            defaultValue={filters.max ?? ""}
            placeholder="Any"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-12 lg:col-span-3">
          <label htmlFor="catalog-sort" className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Sort by
          </label>
          <select
            id="catalog-sort"
            name="sort"
            defaultValue={filters.sort}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          >
            {CATALOG_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 md:col-span-12">
          <button
            type="submit"
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
          >
            Apply filters
          </button>
          {filters.isDirty ? (
            <Link
              href={action}
              className="text-sm font-medium text-stone-600 underline underline-offset-4 hover:text-stone-900"
            >
              Reset filters
            </Link>
          ) : null}
        </div>
      </div>
    </form>
  );
}
