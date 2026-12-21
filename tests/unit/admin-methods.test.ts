import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  LOGO_BUCKET,
  LOGO_MAX_WIDTH,
  MAX_LOGO_BYTES,
  isLogoObjectPath,
  isStagingLogoPath,
  logoExtFromMime,
  logoObjectPath,
  processLogoImage,
  stagingLogoPath,
} from "@/lib/admin/payment-logo";
import {
  METHOD_MESSAGES,
  flattenMethodErrors,
  methodSchema,
} from "@/lib/validation/method";

const METHOD_ID = "11111111-2222-4333-8444-555555555555";

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "Bank transfer — Meezan Bank",
    instructions: "Transfer the exact amount and upload the receipt.",
    sortOrder: "1",
    active: true,
    ...overrides,
  };
}

describe("methodSchema (FR-6.7 fields)", () => {
  it("accepts a complete valid method", () => {
    const parsed = methodSchema.safeParse(validInput());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.sortOrder).toBe(1); // coerce
  });

  it("accepts optional logo fields (absent, empty or null)", () => {
    expect(methodSchema.safeParse(validInput({ logoUploadPath: undefined })).success).toBe(true);
    expect(methodSchema.safeParse(validInput({ logoUploadPath: "" })).success).toBe(true);
    expect(methodSchema.safeParse(validInput({ logoUploadPath: null })).success).toBe(true);
    expect(methodSchema.safeParse(validInput({ removeLogo: true })).success).toBe(true);
  });

  it("enforces name and instructions bounds", () => {
    expect(methodSchema.safeParse(validInput({ name: "  " })).success).toBe(false);
    expect(methodSchema.safeParse(validInput({ name: "x".repeat(101) })).success).toBe(false);
    expect(methodSchema.safeParse(validInput({ instructions: "" })).success).toBe(false);
    expect(
      methodSchema.safeParse(validInput({ instructions: "x".repeat(5001) })).success,
    ).toBe(false);
  });

  it("enforces bounded integer sort orders and a boolean flag", () => {
    expect(methodSchema.safeParse(validInput({ sortOrder: "1.5" })).success).toBe(false);
    expect(methodSchema.safeParse(validInput({ sortOrder: "-1" })).success).toBe(false);
    expect(methodSchema.safeParse(validInput({ sortOrder: "10000" })).success).toBe(false);
    expect(methodSchema.safeParse(validInput({ sortOrder: "42" })).success).toBe(true);
    expect(methodSchema.safeParse(validInput({ active: "yes" })).success).toBe(false);
  });

  it("flattens issues to the first path segment", () => {
    const parsed = methodSchema.safeParse(validInput({ name: "", sortOrder: "abc" }));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const errors = flattenMethodErrors(parsed.error);
      expect(errors.name).toBeTruthy();
      expect(errors.sortOrder).toBeTruthy();
    }
  });

  it("builds the order-count delete guard messages", () => {
    expect(METHOD_MESSAGES.hasOrders("Meezan", 1)).toContain("1 order");
    expect(METHOD_MESSAGES.hasOrders("Meezan", 4)).toContain("4 orders");
    expect(METHOD_MESSAGES.hasOrders("Meezan", 4)).toContain("Deactivate");
    expect(METHOD_MESSAGES.deleteBlocked("Meezan")).toContain("Meezan");
  });
});

describe("payment logo paths (FR-6.7)", () => {
  it("accepts only fresh staging logo objects", () => {
    const path = stagingLogoPath("png");
    expect(path).toMatch(/^staging\/[0-9a-f-]{36}\.png$/);
    expect(isStagingLogoPath(path)).toBe(true);
    expect(isStagingLogoPath(path.replace(".png", ".gif"))).toBe(false);
    expect(isStagingLogoPath(`${METHOD_ID}/logo.webp`)).toBe(false);
    expect(isStagingLogoPath(42)).toBe(false);
  });

  it("builds fresh final paths under the method id and validates them", () => {
    const object = logoObjectPath(METHOD_ID);
    expect(object.startsWith(`${METHOD_ID}/`)).toBe(true);
    expect(object.endsWith(".webp")).toBe(true);
    expect(object).not.toBe(logoObjectPath(METHOD_ID)); // never reused
    expect(isLogoObjectPath(object)).toBe(true);
    expect(isLogoObjectPath(`staging/${object}`)).toBe(false);
    expect(isLogoObjectPath(null)).toBe(false);
  });

  it("maps MIME types", () => {
    expect(logoExtFromMime("image/jpeg")).toBe("jpg");
    expect(logoExtFromMime(" IMAGE/PNG ")).toBe("png");
    expect(logoExtFromMime("image/webp")).toBe("webp");
    expect(logoExtFromMime("image/gif")).toBeNull();
    expect(logoExtFromMime("application/pdf")).toBeNull();
  });

  it("uses the public payment-logos bucket", () => {
    expect(LOGO_BUCKET).toBe("payment-logos");
  });
});

describe("processLogoImage (FR-6.7 ≤400 px WebP)", () => {
  async function makeImage(format: "png" | "jpeg", width = 800, height = 400): Promise<Uint8Array> {
    const pipeline = sharp({
      create: { width, height, channels: 3, background: { r: 20, g: 120, b: 90 } },
    });
    const buffer =
      format === "png"
        ? await pipeline.png().toBuffer()
        : await pipeline.jpeg({ quality: 80 }).toBuffer();
    return new Uint8Array(buffer);
  }

  it("re-encodes to WebP capped at 400 px wide", async () => {
    const input = await makeImage("png", 800, 400);
    const result = await processLogoImage(input, "png");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const meta = await sharp(result.data).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBeLessThanOrEqual(LOGO_MAX_WIDTH);
      expect(result.data.byteLength).toBeLessThanOrEqual(MAX_LOGO_BYTES);
    }
  });

  it("never enlarges a small logo", async () => {
    const input = await makeImage("jpeg", 200, 100);
    const result = await processLogoImage(input, "jpg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const meta = await sharp(result.data).metadata();
      expect(meta.width).toBe(200);
    }
  });

  it("rejects mismatches, corrupt data, empty and oversized input", async () => {
    const png = await makeImage("png");
    expect(await processLogoImage(png, "jpg")).toEqual({ ok: false, reason: "type_mismatch" });
    expect(await processLogoImage(new Uint8Array([]), "png")).toEqual({
      ok: false,
      reason: "invalid_image",
    });

    const corrupt = new Uint8Array(png.slice(0, 40));
    expect(await processLogoImage(corrupt, "png")).toEqual({
      ok: false,
      reason: "invalid_image",
    });

    const huge = new Uint8Array(MAX_LOGO_BYTES + 1);
    huge.set([0x89, 0x50, 0x4e, 0x47]);
    expect(await processLogoImage(huge, "png")).toEqual({ ok: false, reason: "too_large" });
  });
});
