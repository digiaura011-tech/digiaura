import { describe, expect, it } from "vitest";
import {
  CATEGORY_MESSAGES,
  categorySchema,
  flattenCategoryErrors,
} from "@/lib/validation/category";

const ROOT_ID = "11111111-2222-4333-8444-555555555555";

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    parentId: ROOT_ID,
    name: "AI Workflows",
    slug: "ai-workflows",
    description: "Ready-made automation packs.",
    sortOrder: "2",
    isActive: true,
    ...overrides,
  };
}

describe("categorySchema (FR-6.8 subcategory rules)", () => {
  it("accepts a complete valid subcategory", () => {
    const parsed = categorySchema.safeParse(validInput());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.sortOrder).toBe(2); // coerce
  });

  it("accepts minimal fields (empty description, default flags)", () => {
    expect(
      categorySchema.safeParse(
        validInput({ description: "", sortOrder: 0, isActive: false }),
      ).success,
    ).toBe(true);
  });

  it("rejects a missing or non-uuid root", () => {
    expect(categorySchema.safeParse(validInput({ parentId: "" })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ parentId: "root" })).success).toBe(false);
  });

  it("enforces name and slug limits", () => {
    expect(categorySchema.safeParse(validInput({ name: "  " })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ name: "x".repeat(101) })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ slug: "Bad Slug" })).success).toBe(false);
    // Uppercase normalizes to lowercase (valid); characters outside the
    // pattern that survive normalization are rejected.
    expect(categorySchema.safeParse(validInput({ slug: "UPPER" })).success).toBe(true);
    expect(categorySchema.safeParse(validInput({ slug: "—ém—" })).success).toBe(false);
  });

  it("enforces bounded integer sort orders and a boolean flag", () => {
    expect(categorySchema.safeParse(validInput({ sortOrder: "1.5" })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ sortOrder: "-1" })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ sortOrder: "10000" })).success).toBe(false);
    expect(categorySchema.safeParse(validInput({ sortOrder: "42" })).success).toBe(true);
    expect(categorySchema.safeParse(validInput({ isActive: "yes" })).success).toBe(false);
  });

  it("flattens issues to the first path segment", () => {
    const parsed = categorySchema.safeParse(
      validInput({ name: "", sortOrder: "abc" }),
    );
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const errors = flattenCategoryErrors(parsed.error);
      expect(errors.name).toBeTruthy();
      expect(errors.sortOrder).toBeTruthy();
    }
  });

  it("builds the product-count and unique-violation messages", () => {
    expect(CATEGORY_MESSAGES.hasProducts("AI Workflows", 1)).toContain("1 product");
    expect(CATEGORY_MESSAGES.hasProducts("AI Workflows", 3)).toContain("3 products");
    expect(CATEGORY_MESSAGES.deleteBlocked("AI Workflows")).toContain("AI Workflows");
  });
});
