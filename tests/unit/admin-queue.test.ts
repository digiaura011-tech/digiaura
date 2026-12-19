import { describe, expect, it } from "vitest";
import {
  OVERDUE_HOURS,
  formatAge,
  isOverduePending,
  parseQueueFilters,
  subcategoryIdsForRoot,
  sumAmounts,
} from "@/lib/admin/queue";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-19T12:00:00.000Z");

describe("parseQueueFilters (T6.4)", () => {
  it("defaults to all / all when params are missing", () => {
    expect(parseQueueFilters({})).toEqual({ status: "all", root: "all" });
    expect(parseQueueFilters({ status: undefined, root: undefined })).toEqual({
      status: "all",
      root: "all",
    });
  });

  it("accepts valid status and root values", () => {
    expect(parseQueueFilters({ status: "pending", root: "digital-assets" })).toEqual({
      status: "pending",
      root: "digital-assets",
    });
    expect(parseQueueFilters({ status: "rejected", root: "ebooks" })).toEqual({
      status: "rejected",
      root: "ebooks",
    });
  });

  it("falls back to all for unknown or repeated values", () => {
    expect(parseQueueFilters({ status: "hacked", root: "nope" })).toEqual({
      status: "all",
      root: "all",
    });
    expect(parseQueueFilters({ status: ["pending", "approved"] })).toEqual({
      status: "pending",
      root: "all",
    });
    expect(parseQueueFilters({ status: "PENDING" })).toEqual({
      status: "all",
      root: "all",
    });
  });
});

describe("isOverduePending (FR-6.3, >20h red highlight)", () => {
  it("flags pending orders strictly older than 20 hours", () => {
    const row = {
      status: "pending",
      created_at: new Date(NOW - OVERDUE_HOURS * HOUR).toISOString(),
    };
    expect(isOverduePending(row, NOW)).toBe(false); // exactly 20h — not yet
    expect(
      isOverduePending(
        { ...row, created_at: new Date(NOW - OVERDUE_HOURS * HOUR - 60_000).toISOString() },
        NOW,
      ),
    ).toBe(true);
  });

  it("never flags other statuses, even when old", () => {
    const old = new Date(NOW - 100 * HOUR).toISOString();
    expect(isOverduePending({ status: "awaiting_payment", created_at: old }, NOW)).toBe(false);
    expect(isOverduePending({ status: "approved", created_at: old }, NOW)).toBe(false);
    expect(isOverduePending({ status: "rejected", created_at: old }, NOW)).toBe(false);
  });

  it("tolerates unparseable dates", () => {
    expect(isOverduePending({ status: "pending", created_at: "not-a-date" }, NOW)).toBe(false);
  });
});

describe("formatAge (T6.4)", () => {
  it("renders minutes below an hour, hours below 48, then days", () => {
    expect(formatAge(new Date(NOW - 45 * 60_000).toISOString(), NOW)).toBe("45m");
    expect(formatAge(new Date(NOW - 21 * HOUR).toISOString(), NOW)).toBe("21h");
    expect(formatAge(new Date(NOW - 72 * HOUR).toISOString(), NOW)).toBe("3d");
    expect(formatAge(new Date(NOW + HOUR).toISOString(), NOW)).toBe("0m"); // clock skew clamps
    expect(formatAge("not-a-date", NOW)).toBe("");
  });
});

describe("subcategoryIdsForRoot (root derived from the product's category)", () => {
  const categories = [
    { id: "root-1", slug: "digital-assets", parent_id: null },
    { id: "root-2", slug: "ebooks", parent_id: null },
    { id: "sub-1", slug: "templates", parent_id: "root-1" },
    { id: "sub-2", slug: "courses", parent_id: "root-1" },
    { id: "sub-3", slug: "business", parent_id: "root-2" },
  ];

  it("returns only the subcategories under the requested root", () => {
    expect(subcategoryIdsForRoot(categories, "digital-assets")).toEqual(["sub-1", "sub-2"]);
    expect(subcategoryIdsForRoot(categories, "ebooks")).toEqual(["sub-3"]);
  });

  it("never includes the root itself and handles unknown/childless roots", () => {
    expect(subcategoryIdsForRoot(categories, "nope")).toEqual([]);
    expect(subcategoryIdsForRoot([{ id: "r", slug: "x", parent_id: null }], "x")).toEqual([]);
    expect(subcategoryIdsForRoot([], "ebooks")).toEqual([]);
  });
});

describe("sumAmounts (total revenue counter)", () => {
  it("sums numeric strings and numbers, rounded to 2 decimals", () => {
    expect(sumAmounts([])).toBe(0);
    expect(sumAmounts([79, 49])).toBe(128);
    expect(sumAmounts(["79.00", "49.50", 0.25])).toBe(128.75);
    expect(sumAmounts([null, undefined, "nope", 10])).toBe(10); // junk skipped
    expect(sumAmounts(["0.1", "0.2"])).toBe(0.3); // float noise rounded
  });
});
