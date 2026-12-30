"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type FormEvent } from "react";
import { CATALOG_SORTS, MAX_SEARCH_LENGTH, SORT_LABELS, type CatalogFilters } from "@/lib/catalog";
import { catalogHref } from "@/components/catalog/catalog-url";
import { tplButton, tplInput } from "@/components/catalog/template-styles";
import { SearchIcon, SlidersIcon, SortIcon, XIcon } from "@/components/ui/icons";

/**
 * URL-driven catalog filters (specs.md FR-1.3–1.8), laid out like the template:
 * a keyword + price sidebar (bottom panel on mobile) and a sort menu in the
 * sticky toolbar. Every control is part of a plain GET form (works without JS)
 * enhanced with client-side navigation, so search, subcategory, price range
 * and sort all live in the query string — same parameters as before.
 */

/** Quick price ranges; they only fill in the existing min/max filter. */
const PRICE_RANGES: { label: string; min?: number; max?: number }[] = [
  { label: "Under $10", max: 10 },
  { label: "$10 – $25", min: 10, max: 25 },
  { label: "$25 – $50", min: 25, max: 50 },
  { label: "$50 and up", min: 50 },
];

function buildDestination(action: string, form: HTMLFormElement): string {
  const data = new FormData(form);
  return catalogHref(action, {
    q: String(data.get("q") ?? ""),
    subcategory: String(data.get("subcategory") ?? ""),
    min: String(data.get("min") ?? ""),
    max: String(data.get("max") ?? ""),
    sort: String(data.get("sort") ?? "newest"),
  });
}

type FilterProps = {
  action: string;
  filters: CatalogFilters;
  activeSubcategory?: string;
  /** Distinguishes the sidebar and mobile-panel copies (unique ids). */
  idPrefix: string;
  onDone?: () => void;
};

export function FilterForm({ action, filters, activeSubcategory, idPrefix, onDone }: FilterProps) {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onDone?.();
    router.push(buildDestination(action, event.currentTarget));
  }

  return (
    <form method="get" action={action} onSubmit={handleSubmit} className="space-y-6" aria-label="Filter products">
      <input type="hidden" name="subcategory" value={activeSubcategory ?? ""} />
      <input type="hidden" name="sort" value={filters.sort} />
      <div>
        <label htmlFor={`${idPrefix}-q`} className="mb-1.5 block text-sm font-semibold text-ink-950">
          Keyword
        </label>
        <div className="relative">
          <SearchIcon
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-500"
          />
          <input
            id={`${idPrefix}-q`}
            name="q"
            type="search"
            maxLength={MAX_SEARCH_LENGTH}
            defaultValue={filters.q}
            placeholder="e.g. onboarding"
            className={`${tplInput} pl-9`}
          />
        </div>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink-950">Price (USD)</legend>
        <ul className="mb-3 grid grid-cols-2 gap-2">
          {PRICE_RANGES.map((range) => {
            const active = filters.min === range.min && filters.max === range.max;
            return (
              <li key={range.label}>
                <Link
                  href={catalogHref(action, {
                    q: filters.q,
                    subcategory: activeSubcategory,
                    min: range.min,
                    max: range.max,
                    sort: filters.sort,
                  })}
                  onClick={() => onDone?.()}
                  aria-current={active ? "true" : undefined}
                  className={`flex h-9 items-center justify-center rounded-lg border px-2 text-[13px] font-semibold transition-colors ${
                    active
                      ? "border-aura-600 bg-aura-50 text-aura-700"
                      : "border-line-strong text-ink-700 hover:border-ink-300 hover:text-ink-950"
                  }`}
                >
                  {range.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-2">
          <label htmlFor={`${idPrefix}-min`} className="sr-only">
            Min (USD)
          </label>
          <input
            id={`${idPrefix}-min`}
            name="min"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            defaultValue={filters.min ?? ""}
            placeholder="Min"
            className={tplInput}
          />
          <span className="text-ink-500" aria-hidden="true">
            –
          </span>
          <label htmlFor={`${idPrefix}-max`} className="sr-only">
            Max (USD)
          </label>
          <input
            id={`${idPrefix}-max`}
            name="max"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            defaultValue={filters.max ?? ""}
            placeholder="Max"
            className={tplInput}
          />
        </div>
      </fieldset>
      <button type="submit" className={tplButton("primary", "md", "w-full")}>
        Apply filters
      </button>
    </form>
  );
}

/** Sort menu for the sticky toolbar; keeps the other filters as hidden fields. */
export function SortSelect({
  action,
  filters,
  activeSubcategory,
}: {
  action: string;
  filters: CatalogFilters;
  activeSubcategory?: string;
}) {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(buildDestination(action, event.currentTarget));
  }

  return (
    <form method="get" action={action} onSubmit={handleSubmit} aria-label="Sort products" className="flex items-center gap-2">
      <input type="hidden" name="q" value={filters.q} />
      <input type="hidden" name="subcategory" value={activeSubcategory ?? ""} />
      <input type="hidden" name="min" value={filters.min ?? ""} />
      <input type="hidden" name="max" value={filters.max ?? ""} />
      <label htmlFor="catalog-sort" className="relative flex items-center">
        <span className="sr-only">Sort</span>
        <SortIcon size={16} aria-hidden="true" className="pointer-events-none absolute left-3 text-ink-500" />
      <select
        id="catalog-sort"
        name="sort"
        defaultValue={filters.sort}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className={`${tplInput} h-10 w-auto pr-8 pl-9 text-sm font-semibold`}
      >
        {CATALOG_SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </option>
        ))}
      </select>
      </label>
      <noscript>
        <button type="submit" className={tplButton("secondary", "sm")}>
          Sort
        </button>
      </noscript>
    </form>
  );
}

/** Mobile: a Filters button that opens the same form in a bottom panel. */
export function MobileFilters(props: Omit<FilterProps, "idPrefix" | "onDone">) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const active = props.filters.q !== "" || props.filters.min !== undefined || props.filters.max !== undefined;
  const close = () => dialogRef.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="relative inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-3.5 text-sm font-semibold text-ink-950 lg:hidden"
        aria-haspopup="dialog"
      >
        <SlidersIcon size={16} aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Filters</span>
        {active ? (
          <>
            <span
              className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-aura-600 ring-2 ring-white"
              aria-hidden="true"
            />
            <span className="sr-only"> (active)</span>
          </>
        ) : null}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="mobile-filters-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-[22px] bg-white p-6 pb-8 text-ink-700 shadow-lift backdrop:bg-ink-950/40 lg:hidden"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="mobile-filters-title" className="font-display text-xl font-bold text-ink-950">
            Filters
          </h2>
          <button
            type="button"
            onClick={close}
            className="grid size-11 place-items-center rounded-lg hover:bg-ink-950/5"
            aria-label="Close filters"
          >
            <XIcon size={20} aria-hidden="true" />
          </button>
        </div>
        <FilterForm {...props} idPrefix="mobile-filter" onDone={close} />
      </dialog>
    </>
  );
}
