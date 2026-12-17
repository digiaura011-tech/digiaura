/**
 * Catalog query contract (specs.md FR-1, plan.md T2.2).
 *
 * Pure, dependency-free helpers shared by the listing pages and unit tests:
 *   - forgiving URL state parsing (`q`, `subcategory`, `min`, `max`, `sort`)
 *   - LIKE wildcard escaping + PostgREST OR-filter building for `ilike`
 *   - stable sort definitions for `products_public`
 */

export const CATALOG_SORTS = ["newest", "price-asc", "price-desc"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];
export const DEFAULT_SORT: CatalogSort = "newest";

export const MAX_SEARCH_LENGTH = 100;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export type CatalogFilters = {
  /** Trimmed search text, capped at MAX_SEARCH_LENGTH; "" = no search. */
  q: string;
  /** Requested subcategory slug (forgiving — resolved against active list later). */
  subcategory?: string;
  /** Inclusive minimum price in USD. */
  min?: number;
  /** Inclusive maximum price in USD. */
  max?: number;
  /** Valid sort, unknown values fall back to newest. */
  sort: CatalogSort;
  /** True when any filter (not sort) is applied. */
  hasActiveFilters: boolean;
  /** True when any URL state differs from defaults (controls Reset link). */
  isDirty: boolean;
  /** min > max → the listing renders the "no matches" empty state. */
  minGreaterThanMax: boolean;
};

export const SORT_LABELS: Record<CatalogSort, string> = {
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
};

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parsePrice(value: string | undefined): number | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

export function parseSort(value: string | undefined): CatalogSort {
  if (typeof value === "string" && (CATALOG_SORTS as readonly string[]).includes(value)) {
    return value as CatalogSort;
  }
  return DEFAULT_SORT;
}

export function parseCatalogParams(raw: SearchParamsRecord): CatalogFilters {
  const rawQ = firstValue(raw.q);
  const q = (rawQ ?? "").trim().slice(0, MAX_SEARCH_LENGTH);

  const rawSubcategory = firstValue(raw.subcategory);
  const normalizedSubcategory = rawSubcategory?.trim().toLowerCase();
  const subcategory =
    normalizedSubcategory && SLUG_PATTERN.test(normalizedSubcategory)
      ? normalizedSubcategory
      : undefined;

  const min = parsePrice(firstValue(raw.min));
  const max = parsePrice(firstValue(raw.max));
  const sort = parseSort(firstValue(raw.sort));

  const hasActiveFilters =
    q !== "" || subcategory !== undefined || min !== undefined || max !== undefined;

  return {
    q,
    subcategory,
    min,
    max,
    sort,
    hasActiveFilters,
    isDirty: hasActiveFilters || sort !== DEFAULT_SORT,
    minGreaterThanMax: min !== undefined && max !== undefined && min > max,
  };
}

/**
 * Escapes LIKE wildcards (`%`, `_`) and the escape character itself so user
 * input is matched literally by Postgres ILIKE (specs.md FR-1.3).
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Builds the PostgREST `.or()` expression matching search text against
 * title, tagline and description. Values are double-quoted per PostgREST
 * filter grammar so commas, parentheses and quotes cannot break the filter:
 * LIKE escapes are preserved by escaping `\` and `"` for the quoted literal.
 */
export function buildSearchOrFilter(searchText: string): string {
  const escapedLike = escapeLikePattern(searchText);
  const quoted = `%${escapedLike}%`
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
  const value = `"${quoted}"`;
  return [
    `title.ilike.${value}`,
    `tagline.ilike.${value}`,
    `description.ilike.${value}`,
  ].join(",");
}

export type SortSpec = {
  column: "created_at" | "price_usd";
  ascending: boolean;
};

export type OrderClause = {
  column: "created_at" | "price_usd" | "sort_order" | "id";
  ascending: boolean;
};

/**
 * Primary sort column/direction for a catalog sort. Stable tiebreakers are
 * always appended in TIEBREAKERS order: sort_order asc, created_at desc, id asc
 * (specs.md FR-1.6).
 */
export function primarySort(sort: CatalogSort): SortSpec {
  switch (sort) {
    case "price-asc":
      return { column: "price_usd", ascending: true };
    case "price-desc":
      return { column: "price_usd", ascending: false };
    default:
      return { column: "created_at", ascending: false };
  }
}

export const TIEBREAKERS = [
  { column: "sort_order", ascending: true },
  { column: "created_at", ascending: false },
  { column: "id", ascending: true },
] as const;

/** Ordered list of all order clauses (primary first, then tiebreakers). */
export function orderClauses(sort: CatalogSort): OrderClause[] {
  const primary = primarySort(sort);
  const rest: OrderClause[] = TIEBREAKERS.filter(
    (clause) => !(clause.column === primary.column && clause.ascending === primary.ascending),
  ).map((clause) => ({ column: clause.column, ascending: clause.ascending }));
  return [primary, ...rest];
}
