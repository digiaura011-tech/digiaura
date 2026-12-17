import { describe, expect, it } from "vitest";
import {
  buildSearchOrFilter,
  escapeLikePattern,
  orderClauses,
  parseCatalogParams,
  parsePrice,
  parseSort,
  primarySort,
} from "@/lib/catalog";

describe("catalog URL parsing", () => {
  it("defaults to no filters and the newest sort", () => {
    const filters = parseCatalogParams({});
    expect(filters).toEqual({
      q: "",
      subcategory: undefined,
      min: undefined,
      max: undefined,
      sort: "newest",
      hasActiveFilters: false,
      isDirty: false,
      minGreaterThanMax: false,
    });
  });

  it("trims search, caps at 100 characters and ignores blank values", () => {
    const long = `  ${"a".repeat(140)}  `;
    expect(parseCatalogParams({ q: long }).q).toHaveLength(100);
    expect(parseCatalogParams({ q: "   " }).q).toBe("");
    expect(parseCatalogParams({ q: "   " }).hasActiveFilters).toBe(false);
  });

  it("accepts first value of repeated query params", () => {
    expect(parseCatalogParams({ q: ["workflow", "other"] }).q).toBe("workflow");
  });

  it("normalises valid subcategory slugs and drops invalid ones", () => {
    expect(parseCatalogParams({ subcategory: " Courses " }).subcategory).toBe("courses");
    expect(parseCatalogParams({ subcategory: "Bad Slug!" }).subcategory).toBeUndefined();
    expect(parseCatalogParams({ subcategory: "" }).subcategory).toBeUndefined();
  });

  it("parses inclusive price bounds and ignores non-numeric values", () => {
    expect(parsePrice("19.99")).toBe(19.99);
    expect(parsePrice("0")).toBe(0);
    expect(parsePrice("")).toBeUndefined();
    expect(parsePrice("abc")).toBeUndefined();
    expect(parsePrice("-5")).toBeUndefined();
    expect(parsePrice("1e3")).toBeUndefined();
    const filters = parseCatalogParams({ min: "20", max: "50" });
    expect(filters.min).toBe(20);
    expect(filters.max).toBe(50);
    expect(filters.hasActiveFilters).toBe(true);
  });

  it("flags min > max so the listing can render the no-matches state", () => {
    const filters = parseCatalogParams({ min: "50", max: "20" });
    expect(filters.minGreaterThanMax).toBe(true);
    expect(parseCatalogParams({ min: "20", max: "20" }).minGreaterThanMax).toBe(false);
  });

  it("falls back to newest for unknown sort values and accepts known ones", () => {
    expect(parseSort("price-asc")).toBe("price-asc");
    expect(parseSort("price-desc")).toBe("price-desc");
    expect(parseSort("newest")).toBe("newest");
    expect(parseSort("cheapest")).toBe("newest");
    expect(parseSort(undefined)).toBe("newest");
    const onlySort = parseCatalogParams({ sort: "price-desc" });
    expect(onlySort.sort).toBe("price-desc");
    expect(onlySort.hasActiveFilters).toBe(false);
    expect(onlySort.isDirty).toBe(true);
  });

  it("treats all filters as combinable active state", () => {
    const filters = parseCatalogParams({
      q: "workflow",
      subcategory: "ai-workflows",
      min: "10",
      max: "60",
      sort: "price-asc",
    });
    expect(filters).toMatchObject({
      q: "workflow",
      subcategory: "ai-workflows",
      min: 10,
      max: 60,
      sort: "price-asc",
      hasActiveFilters: true,
      isDirty: true,
      minGreaterThanMax: false,
    });
  });
});

describe("catalog LIKE escaping and OR filter", () => {
  it("escapes %, _ and backslash so input matches literally", () => {
    expect(escapeLikePattern("100%_off\\now")).toBe("100\\%\\_off\\\\now");
    expect(escapeLikePattern("plain text")).toBe("plain text");
  });

  it("builds a quoted PostgREST or-filter over title, tagline and description", () => {
    const filter = buildSearchOrFilter("100%");
    expect(filter).toBe(
      'title.ilike."%100\\\\%%",tagline.ilike."%100\\\\%%",description.ilike."%100\\\\%%"',
    );
  });

  it("quotes commas, parentheses and double quotes so the filter cannot break", () => {
    const filter = buildSearchOrFilter('a,b "c" (d)');
    expect(filter).toContain('title.ilike."%a,b \\"c\\" (d)%"');
    // three columns, exactly two separators outside quotes
    expect(filter.split('",')).toHaveLength(3);
  });
});

describe("catalog sorting", () => {
  it("uses the expected primary sort columns", () => {
    expect(primarySort("newest")).toEqual({ column: "created_at", ascending: false });
    expect(primarySort("price-asc")).toEqual({ column: "price_usd", ascending: true });
    expect(primarySort("price-desc")).toEqual({ column: "price_usd", ascending: false });
  });

  it("appends stable tiebreakers: sort_order asc, created_at desc, id asc", () => {
    expect(orderClauses("newest")).toEqual([
      { column: "created_at", ascending: false },
      { column: "sort_order", ascending: true },
      { column: "id", ascending: true },
    ]);
    expect(orderClauses("price-asc")).toEqual([
      { column: "price_usd", ascending: true },
      { column: "sort_order", ascending: true },
      { column: "created_at", ascending: false },
      { column: "id", ascending: true },
    ]);
    expect(orderClauses("price-desc")).toEqual([
      { column: "price_usd", ascending: false },
      { column: "sort_order", ascending: true },
      { column: "created_at", ascending: false },
      { column: "id", ascending: true },
    ]);
  });
});
