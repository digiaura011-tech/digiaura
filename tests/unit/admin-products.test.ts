import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  COVER_BUCKET,
  COVER_MAX_WIDTH,
  FILE_BUCKET,
  MAX_COVER_BYTES,
  coverExtFromMime,
  coverExtFromPath,
  coverObjectPath,
  extFromFileName,
  fileObjectPath,
  isStagingCoverPath,
  isStagingFilePath,
  processCoverImage,
  productPrefix,
  sanitizeFileName,
  stagingCoverPath,
  stagingFilePath,
} from "@/lib/admin/product-image";
import {
  flattenProductErrors,
  parseProductFilters,
  productSchema,
  subcategoriesForRoot,
} from "@/lib/validation/product";
import { nextFreeSlug, slugWithSuffix, slugify } from "@/lib/validation/slug";

const PRODUCT_ID = "11111111-2222-4333-8444-555555555555";

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    title: "AI Prompt Engineering Bundle",
    slug: "ai-prompt-engineering-bundle",
    tagline: "Everything you need to prompt like a pro.",
    description: "## Inside\n\n- 200 prompts",
    priceUsd: "49.99",
    compareAtUsd: "99.00",
    rootSlug: "digital-assets",
    categoryId: "22222222-3333-4444-9555-666666666666",
    status: "draft",
    isFeaturedOffer: false,
    ...overrides,
  };
}

describe("slugify / suffix helpers (FR-6.5 / FR-6.8)", () => {
  it("builds DB-pattern slugs from titles", () => {
    expect(slugify("AI Prompt Bundle!")).toBe("ai-prompt-bundle");
    expect(slugify("  --Hello-- World  ")).toBe("hello-world");
    expect(slugify("v2.0 Release")).toBe("v2-0-release");
    expect(slugify("already-a-slug")).toBe("already-a-slug");
  });

  it("falls back when nothing usable remains and caps the length", () => {
    expect(slugify("???", "product")).toBe("product");
    expect(slugify("!!")).toBe("item");
    const long = slugify("a".repeat(400));
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith("-")).toBe(false);
  });

  it("picks the first free numeric suffix", () => {
    expect(nextFreeSlug("bundle", [])).toBe("bundle");
    expect(nextFreeSlug("bundle", ["bundle"])).toBe("bundle-2");
    expect(nextFreeSlug("bundle", ["bundle", "bundle-2"])).toBe("bundle-3");
    expect(slugWithSuffix("bundle", 1)).toBe("bundle");
    expect(slugWithSuffix("bundle", 4)).toBe("bundle-4");
  });
});

describe("productSchema (FR-6.5 ten fields)", () => {
  it("accepts a complete valid draft", () => {
    const parsed = productSchema.safeParse(validInput());
    expect(parsed.success).toBe(true);
  });

  it("accepts an empty description and empty compare-at price", () => {
    const parsed = productSchema.safeParse(
      validInput({ description: "", compareAtUsd: "" }),
    );
    expect(parsed.success).toBe(true);
  });

  it("rejects titles, taglines and slugs outside the spec limits", () => {
    expect(productSchema.safeParse(validInput({ title: "x".repeat(121) })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ title: "  " })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ tagline: "x".repeat(201) })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ slug: "Bad Slug" })).success).toBe(false);
    // Slugs are normalized to lowercase, not rejected — but non-pattern
    // characters that survive normalization still fail.
    expect(productSchema.safeParse(validInput({ slug: "UPPER" })).success).toBe(true);
    expect(productSchema.safeParse(validInput({ slug: "—ém dash—" })).success).toBe(false);
  });

  it("enforces USD money formatting and compare-at > price", () => {
    expect(productSchema.safeParse(validInput({ priceUsd: "49.999" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ priceUsd: "-5" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ priceUsd: "abc" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ priceUsd: "49" })).success).toBe(true);

    const equal = productSchema.safeParse(validInput({ priceUsd: "50", compareAtUsd: "50" }));
    expect(equal.success).toBe(false);
    const lower = productSchema.safeParse(validInput({ priceUsd: "50", compareAtUsd: "40" }));
    expect(lower.success).toBe(false);
  });

  it("rejects unknown roots, non-uuid subcategories and bad statuses", () => {
    expect(productSchema.safeParse(validInput({ rootSlug: "courses" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ categoryId: "not-a-uuid" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ status: "archived" })).success).toBe(false);
    expect(productSchema.safeParse(validInput({ isFeaturedOffer: "yes" })).success).toBe(false);
  });

  it("flattens issues to the first path segment", () => {
    const parsed = productSchema.safeParse(validInput({ priceUsd: "nope", title: "" }));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const errors = flattenProductErrors(parsed.error);
      expect(errors.priceUsd).toBeTruthy();
      expect(errors.title).toBeTruthy();
    }
  });
});

describe("subcategoriesForRoot (AC-12 root → subcategory dependency)", () => {
  const ROOT_A = "aaaaaaaa-1111-4111-8111-111111111111";
  const ROOT_B = "bbbbbbbb-2222-4222-8222-222222222222";
  const categories = [
    { id: ROOT_A, slug: "digital-assets", parent_id: null, is_active: true },
    { id: ROOT_B, slug: "ebooks", parent_id: null, is_active: true },
    { id: "1", slug: "ai-workflows", parent_id: ROOT_A, is_active: true },
    { id: "2", slug: "courses", parent_id: ROOT_A, is_active: false },
    { id: "3", slug: "business", parent_id: ROOT_B, is_active: true },
    { id: "4", slug: "marketing", parent_id: ROOT_B, is_active: false },
  ];

  it("returns only active subcategories of the chosen root", () => {
    const options = subcategoriesForRoot(categories, "digital-assets", null);
    expect(options.map((row) => row.id)).toEqual(["1"]);
    expect(subcategoriesForRoot(categories, "ebooks", null).map((row) => row.id)).toEqual(["3"]);
  });

  it("keeps the current subcategory even when it was deactivated", () => {
    const options = subcategoriesForRoot(categories, "digital-assets", "2");
    expect(options.map((row) => row.id)).toEqual(["1", "2"]);
    // …but only when it still belongs to the chosen root.
    const crossRoot = subcategoriesForRoot(categories, "ebooks", "2");
    expect(crossRoot.map((row) => row.id)).toEqual(["3"]);
  });

  it("clears on unknown roots and never leaks the other root's rows", () => {
    expect(subcategoriesForRoot(categories, "courses", null)).toEqual([]);
    expect(subcategoriesForRoot(categories, "", null)).toEqual([]);
    const ids = subcategoriesForRoot(categories, "digital-assets", null).map((row) => row.id);
    expect(ids).not.toContain("3");
  });
});

describe("parseProductFilters (FR-6.5 / FR-6.8 link)", () => {
  it("keeps valid filters and falls back to all for junk", () => {
    const uuid = "33333333-4444-4555-8666-777777777777";
    expect(parseProductFilters({ category: uuid, status: "published" })).toEqual({
      categoryId: uuid,
      status: "published",
    });
    expect(parseProductFilters({ category: "../../etc", status: "hacked" })).toEqual({
      categoryId: "all",
      status: "all",
    });
    expect(parseProductFilters({})).toEqual({ categoryId: "all", status: "all" });
    expect(parseProductFilters({ category: [uuid, "x"] }).categoryId).toBe(uuid);
  });
});

describe("storage path guards (FR-6.5.1)", () => {
  it("accepts only fresh staging objects", () => {
    const cover = stagingCoverPath("jpg");
    const file = stagingFilePath("pdf");
    expect(cover).toMatch(/^staging\/[0-9a-f-]{36}\.jpg$/);
    expect(file).toMatch(/^staging\/[0-9a-f-]{36}\.pdf$/);
    expect(isStagingCoverPath(cover)).toBe(true);
    expect(isStagingCoverPath(file.replace(".pdf", ".gif"))).toBe(false);
    expect(isStagingCoverPath(`${PRODUCT_ID}/covers/x.webp`)).toBe(false);
    expect(isStagingCoverPath(42)).toBe(false);
    expect(isStagingFilePath(file)).toBe(true);
    expect(isStagingFilePath("staging/short.pdf")).toBe(false);
  });

  it("builds fresh final paths under the product prefix", () => {
    const cover = coverObjectPath(PRODUCT_ID);
    const file = fileObjectPath(PRODUCT_ID, "zip");
    expect(cover.startsWith(`${PRODUCT_ID}/covers/`)).toBe(true);
    expect(cover.endsWith(".webp")).toBe(true);
    expect(cover).not.toBe(coverObjectPath(PRODUCT_ID)); // never reused
    expect(file.startsWith(`${PRODUCT_ID}/files/`)).toBe(true);
    expect(file.endsWith(".zip")).toBe(true);
    expect(productPrefix(PRODUCT_ID)).toBe(`${PRODUCT_ID}/`);
    expect(coverExtFromPath(cover)).toBe("webp");
    expect(coverExtFromPath(file)).toBeNull();
  });

  it("maps MIME types and file names", () => {
    expect(coverExtFromMime("image/jpeg")).toBe("jpg");
    expect(coverExtFromMime(" IMAGE/PNG ")).toBe("png");
    expect(coverExtFromMime("image/webp")).toBe("webp");
    expect(coverExtFromMime("image/gif")).toBeNull();
    expect(coverExtFromMime("application/pdf")).toBeNull();

    expect(extFromFileName("Bundle.ZIP")).toBe("zip");
    expect(extFromFileName("report.pdf")).toBe("pdf");
    expect(extFromFileName("noextension")).toBe("bin");
    expect(extFromFileName("weird.")).toBe("bin");
  });

  it("sanitizes download file names", () => {
    expect(sanitizeFileName("a/b\\c:file.pdf")).toBe("a b c file.pdf");
    expect(sanitizeFileName("")).toBe("download");
    expect(sanitizeFileName("x".repeat(300)).length).toBeLessThanOrEqual(200);
  });
});

describe("processCoverImage (FR-6.5.1 ≤1200 px WebP)", () => {
  async function makeImage(format: "png" | "jpeg", width = 1600, height = 1200): Promise<Uint8Array> {
    const pipeline = sharp({
      create: { width, height, channels: 3, background: { r: 30, g: 90, b: 160 } },
    });
    const buffer =
      format === "png" ? await pipeline.png().toBuffer() : await pipeline.jpeg({ quality: 80 }).toBuffer();
    return new Uint8Array(buffer);
  }

  it("re-encodes to WebP capped at 1200 px wide", async () => {
    const input = await makeImage("png", 1600, 1200);
    const result = await processCoverImage(input, "png");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const meta = await sharp(result.data).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBeLessThanOrEqual(COVER_MAX_WIDTH);
      expect(result.data.byteLength).toBeLessThanOrEqual(MAX_COVER_BYTES);
    }
  });

  it("never enlarges a small cover", async () => {
    const input = await makeImage("jpeg", 800, 600);
    const result = await processCoverImage(input, "jpg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const meta = await sharp(result.data).metadata();
      expect(meta.width).toBe(800);
    }
  });

  it("rejects mismatches, corrupt data, empty and oversized input", async () => {
    const png = await makeImage("png");
    expect(await processCoverImage(png, "jpg")).toEqual({ ok: false, reason: "type_mismatch" });
    expect(await processCoverImage(new Uint8Array([]), "png")).toEqual({
      ok: false,
      reason: "invalid_image",
    });

    const corrupt = new Uint8Array(png.slice(0, 40)); // signature intact, data cut
    expect(await processCoverImage(corrupt, "png")).toEqual({
      ok: false,
      reason: "invalid_image",
    });

    const huge = new Uint8Array(MAX_COVER_BYTES + 1);
    huge.set([0x89, 0x50, 0x4e, 0x47]);
    expect(await processCoverImage(huge, "png")).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("buckets (0003_storage.sql)", () => {
  it("covers live in the public images bucket, files in the private one", () => {
    expect(COVER_BUCKET).toBe("product-images");
    expect(FILE_BUCKET).toBe("products");
  });
});
