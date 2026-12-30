/**
 * Builds catalog URLs with the same query contract as the filter form
 * (specs.md FR-1.3–1.8): `q`, `subcategory`, `min`, `max`, `sort` in that
 * order, empty values dropped, `sort=newest` omitted. Used for the subcategory
 * chips, price quick-ranges and removable filter tags, which are plain links.
 */
export type CatalogUrlState = {
  q?: string;
  subcategory?: string;
  min?: number | string;
  max?: number | string;
  sort?: string;
};

export function catalogHref(action: string, state: CatalogUrlState): string {
  const params = new URLSearchParams();

  const q = String(state.q ?? "").trim();
  if (q) params.set("q", q);

  const subcategory = String(state.subcategory ?? "");
  if (subcategory) params.set("subcategory", subcategory);

  const min = String(state.min ?? "").trim();
  if (min) params.set("min", min);

  const max = String(state.max ?? "").trim();
  if (max) params.set("max", max);

  const sort = String(state.sort ?? "newest");
  if (sort && sort !== "newest") params.set("sort", sort);

  const queryString = params.toString();
  return queryString ? `${action}?${queryString}` : action;
}
