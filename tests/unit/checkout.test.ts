import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { isAllowlistedAdminEmail, parseAdminEmails } from "@/lib/checkout/admin-email";
import { clientIpFromForwardedFor, normalizeIp } from "@/lib/checkout/ip";
import {
  extFromProofPath,
  MAX_PROOF_BYTES,
  proofObjectPath,
  sanitizeProofImage,
  sniffImageExtension,
} from "@/lib/checkout/image";
import {
  CHECKOUT_COOKIE_MAX_AGE_SECONDS,
  signCheckoutSession,
  verifyCheckoutSession,
} from "@/lib/checkout/session";
import {
  generateOtpCode,
  hashOtpCode,
  otpCodeMatches,
} from "@/lib/otp";
import { formatUsdExact } from "@/lib/site";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  checkoutContactSchema,
  checkoutSubmitSchema,
  flattenFieldErrors,
} from "@/lib/validation/checkout";

const SECRET = "unit-test-cookie-secret-0123456789abcdef";

const VALID_SUBMIT = {
  fullName: "Ada Lovelace",
  email: "Ada.Lovelace@Example.com",
  phone: "+1 555 010 1234",
  password: "correct-horse",
  transactionId: "TXN-123456",
  paymentMethodId: "11111111-1111-4111-8111-111111111111",
  screenshotPath: "22222222-2222-4222-8222-222222222222/proof.png",
  otp: "123456",
  turnstileToken: "turnstile-token",
  terms: true,
};

describe("checkout session cookie", () => {
  it("signs and verifies a session roundtrip", () => {
    const now = 1_800_000_000;
    const cookie = signCheckoutSession(
      { sid: "0123456789abcdef0123456789abcdef", productId: "prod-1", orderId: "order-1" },
      SECRET,
      now,
    );
    const verified = verifyCheckoutSession(cookie, SECRET, now + 10);
    expect(verified).toEqual({
      sid: "0123456789abcdef0123456789abcdef",
      productId: "prod-1",
      orderId: "order-1",
      exp: now + CHECKOUT_COOKIE_MAX_AGE_SECONDS,
    });
  });

  it("rejects tampered payloads, wrong secrets and malformed values", () => {
    const now = 1_800_000_000;
    const cookie = signCheckoutSession({ sid: "sid-0123456789", productId: "prod-1" }, SECRET, now);
    const [payload, sig] = cookie.split(".");

    const forgedPayload = Buffer.from(
      JSON.stringify({
        sid: "sid-0123456789",
        productId: "prod-1",
        orderId: "order-evil",
        exp: now + 3600,
      }),
    ).toString("base64url");

    expect(verifyCheckoutSession(`${forgedPayload}.${sig}`, SECRET, now + 10)).toBeNull();
    expect(verifyCheckoutSession(`${payload}.${sig.slice(0, -2)}xx`, SECRET, now + 10)).toBeNull();
    expect(verifyCheckoutSession(cookie, "another-secret-0123456789abcdefghijkl", now + 10)).toBeNull();
    expect(verifyCheckoutSession("not-a-cookie", SECRET, now)).toBeNull();
    expect(verifyCheckoutSession("", SECRET, now)).toBeNull();
    expect(verifyCheckoutSession(undefined, SECRET, now)).toBeNull();
    expect(verifyCheckoutSession(`${payload}.${sig}.extra`, SECRET, now)).toBeNull();
  });

  it("rejects expired sessions", () => {
    const now = 1_800_000_000;
    const cookie = signCheckoutSession(
      { sid: "sid-0123456789", productId: "prod-1", exp: now + 60 },
      SECRET,
      now,
    );
    expect(verifyCheckoutSession(cookie, SECRET, now + 59)).not.toBeNull();
    expect(verifyCheckoutSession(cookie, SECRET, now + 60)).toBeNull();
    expect(verifyCheckoutSession(cookie, SECRET, now + 61)).toBeNull();
  });
});

describe("client IP extraction", () => {
  it("takes the first x-forwarded-for hop and normalizes ports/brackets", () => {
    expect(normalizeIp("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(normalizeIp("203.0.113.7:54321")).toBe("203.0.113.7");
    expect(normalizeIp("[2001:DB8::1]:443")).toBe("2001:db8::1");
    expect(normalizeIp("  ")).toBe("unknown");
    expect(normalizeIp("<script>alert(1)</script>")).toBe("unknown");
    expect(normalizeIp("a".repeat(100)).length).toBeLessThanOrEqual(45);
  });

  it("falls back to x-real-ip and then unknown", () => {
    expect(clientIpFromForwardedFor(null, "198.51.100.9")).toBe("198.51.100.9");
    expect(clientIpFromForwardedFor("garbage", "198.51.100.9")).toBe("198.51.100.9");
    expect(clientIpFromForwardedFor(undefined, undefined)).toBe("unknown");
  });
});

describe("checkout validation", () => {
  it("accepts a valid submission and normalizes email", () => {
    const parsed = checkoutSubmitSchema.parse(VALID_SUBMIT);
    expect(parsed.email).toBe("ada.lovelace@example.com");
    expect(parsed.terms).toBe(true);
  });

  it("allows an empty password (existing account) but rejects short non-empty values", () => {
    expect(checkoutSubmitSchema.safeParse({ ...VALID_SUBMIT, password: "" }).success).toBe(true);
    const short = checkoutSubmitSchema.safeParse({ ...VALID_SUBMIT, password: "short" });
    expect(short.success).toBe(false);
    if (!short.success) {
      expect(flattenFieldErrors(short.error).password).toContain("at least 8");
    }
  });

  it("rejects invalid contact, txn, otp, screenshot and terms fields", () => {
    const parsed = checkoutSubmitSchema.safeParse({
      ...VALID_SUBMIT,
      fullName: "A",
      email: "not-an-email",
      phone: "12345",
      transactionId: "abc",
      otp: "12ab",
      screenshotPath: "",
      turnstileToken: "",
      terms: false,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const errors = flattenFieldErrors(parsed.error);
      expect(Object.keys(errors).sort()).toEqual(
        [
          "email",
          "fullName",
          "otp",
          "phone",
          "screenshotPath",
          "terms",
          "transactionId",
          "turnstileToken",
        ].sort(),
      );
    }
  });

  it("contact schema validates the OTP prerequisites only", () => {
    expect(
      checkoutContactSchema.safeParse({
        fullName: "Ada Lovelace",
        email: "ada@example.com",
        phone: "+44 20 7946 0958",
      }).success,
    ).toBe(true);
    expect(
      checkoutContactSchema.safeParse({ fullName: "", email: "x@y.z", phone: "+1 555 010 1234" })
        .success,
    ).toBe(false);
  });
});

describe("admin email allowlist", () => {
  it("parses and matches case-insensitively", () => {
    expect(parseAdminEmails(" A@Example.com, ,b@example.com ")).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
    expect(isAllowlistedAdminEmail("B@EXAMPLE.COM", "a@example.com,b@example.com")).toBe(true);
    expect(isAllowlistedAdminEmail("c@example.com", "a@example.com,b@example.com")).toBe(false);
    expect(isAllowlistedAdminEmail("", "a@example.com")).toBe(false);
  });
});

describe("OTP crypto helpers", () => {
  const secret = "unit-test-otp-secret-0123456789abcdefgh";

  it("generates 6-digit numeric codes", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateOtpCode()).toMatch(/^\d{6}$/);
    }
  });

  it("hashes deterministically and binds order + email", () => {
    const base = hashOtpCode({ code: "123456", orderId: "order-1", email: "Ada@Example.com", secret });
    expect(base).toBe(
      hashOtpCode({ code: "123456", orderId: "order-1", email: " ada@example.com ", secret }),
    );
    expect(hashOtpCode({ code: "123456", orderId: "order-2", email: "ada@example.com", secret })).not.toBe(base);
    expect(hashOtpCode({ code: "123456", orderId: "order-1", email: "eve@example.com", secret })).not.toBe(base);
    expect(hashOtpCode({ code: "123457", orderId: "order-1", email: "ada@example.com", secret })).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
  });

  it("constant-time matches only the correct code/order/email", () => {
    const expectedHash = hashOtpCode({
      code: "654321",
      orderId: "order-1",
      email: "ada@example.com",
      secret,
    });
    expect(
      otpCodeMatches({ code: "654321", orderId: "order-1", email: "ada@example.com", expectedHash, secret }),
    ).toBe(true);
    expect(
      otpCodeMatches({ code: "654322", orderId: "order-1", email: "ada@example.com", expectedHash, secret }),
    ).toBe(false);
    expect(
      otpCodeMatches({ code: "654321", orderId: "order-2", email: "ada@example.com", expectedHash, secret }),
    ).toBe(false);
    expect(
      otpCodeMatches({ code: "654321", orderId: "order-1", email: "eve@example.com", expectedHash, secret }),
    ).toBe(false);
    expect(
      otpCodeMatches({ code: "654321", orderId: "order-1", email: "ada@example.com", expectedHash: "zz", secret }),
    ).toBe(false);
  });
});

describe("Turnstile verification", () => {
  it("posts secret, response and remoteip to siteverify and accepts success", async () => {
    let seenUrl = "";
    let seenBody = "";
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = String(init?.body ?? "");
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as typeof fetch;

    const result = await verifyTurnstile({
      token: "tok-123",
      secretKey: "secret-key",
      remoteIp: "203.0.113.7",
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(seenUrl).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const form = new URLSearchParams(seenBody);
    expect(form.get("secret")).toBe("secret-key");
    expect(form.get("response")).toBe("tok-123");
    expect(form.get("remoteip")).toBe("203.0.113.7");
  });

  it("fails closed on rejection, non-200, network error and missing inputs", async () => {
    const rejected = (async () =>
      new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), {
        status: 200,
      })) as typeof fetch;
    expect((await verifyTurnstile({ token: "t", secretKey: "s", fetchImpl: rejected })).ok).toBe(false);

    const httpError = (async () => new Response("no", { status: 503 })) as typeof fetch;
    expect((await verifyTurnstile({ token: "t", secretKey: "s", fetchImpl: httpError })).ok).toBe(false);

    const network = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    expect((await verifyTurnstile({ token: "t", secretKey: "s", fetchImpl: network })).ok).toBe(false);

    expect((await verifyTurnstile({ token: "", secretKey: "s" })).ok).toBe(false);
    expect((await verifyTurnstile({ token: "t", secretKey: "" })).ok).toBe(false);
  });
});

describe("payment proof images", () => {
  it("sniffs JPEG, PNG and WebP magic bytes", () => {
    expect(sniffImageExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(
      sniffImageExtension(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])),
    ).toBe("png");
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    expect(sniffImageExtension(webp)).toBe("webp");
    expect(sniffImageExtension(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull();
    expect(sniffImageExtension(new Uint8Array([]))).toBeNull();
  });

  it("derives and validates the deterministic proof path", () => {
    const orderId = "22222222-2222-4222-8222-222222222222";
    expect(proofObjectPath(orderId, "webp")).toBe(`${orderId}/proof.webp`);
    expect(extFromProofPath(orderId, `${orderId}/proof.jpg`)).toBe("jpg");
    expect(extFromProofPath(orderId, `${orderId}/proof.png`)).toBe("png");
    expect(extFromProofPath(orderId, `${orderId}/proof.gif`)).toBeNull();
    expect(extFromProofPath(orderId, `other/proof.png`)).toBeNull();
    expect(extFromProofPath(orderId, `${orderId}/../proof.png`)).toBeNull();
  });

  async function makeImage(format: "jpeg" | "png" | "webp"): Promise<Uint8Array> {
    const pipeline = sharp({
      create: { width: 12, height: 12, channels: 3, background: { r: 180, g: 110, b: 40 } },
    });
    const buffer =
      format === "jpeg"
        ? await pipeline.jpeg({ quality: 90 }).toBuffer()
        : format === "png"
          ? await pipeline.png().toBuffer()
          : await pipeline.webp().toBuffer();
    return new Uint8Array(buffer);
  }

  it("re-encodes valid JPG, PNG and WebP and returns the matching content type", async () => {
    for (const [format, ext, contentType] of [
      ["jpeg", "jpg", "image/jpeg"],
      ["png", "png", "image/png"],
      ["webp", "webp", "image/webp"],
    ] as const) {
      const input = await makeImage(format);
      const result = await sanitizeProofImage(input, ext);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.ext).toBe(ext);
        expect(result.contentType).toBe(contentType);
        expect(sniffImageExtension(result.data)).toBe(ext);
        expect(result.data.byteLength).toBeGreaterThan(0);
        expect(result.data.byteLength).toBeLessThanOrEqual(MAX_PROOF_BYTES);
      }
    }
  });

  it("strips EXIF metadata from JPEG during sanitize", async () => {
    const inputExif = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 80, b: 160 } },
    })
      .jpeg()
      .withExif({ IFD0: { Copyright: "DG AURA UNIT TEST", Artist: "Unit Test" } })
      .toBuffer();
    const before = await sharp(inputExif).metadata();
    expect(before.exif).toBeDefined();

    const result = await sanitizeProofImage(new Uint8Array(inputExif), "jpg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const after = await sharp(Buffer.from(result.data)).metadata();
      expect(after.format).toBe("jpeg");
      expect(after.exif).toBeUndefined();
    }
  });

  it("rejects wrong types, corrupt data, empty and oversized inputs", async () => {
    const png = await makeImage("png");
    const mismatch = await sanitizeProofImage(png, "jpg");
    expect(mismatch).toEqual({ ok: false, reason: "type_mismatch" });

    const corrupt = new Uint8Array(png);
    corrupt.fill(0, 20);
    const invalid = await sanitizeProofImage(corrupt.subarray(0, 60), "png");
    expect(invalid.ok).toBe(false);

    expect(await sanitizeProofImage(new Uint8Array([]), "png")).toEqual({
      ok: false,
      reason: "empty",
    });

    const huge = new Uint8Array(MAX_PROOF_BYTES + 1);
    huge.set([0xff, 0xd8, 0xff]);
    expect(await sanitizeProofImage(huge, "jpg")).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("formatUsdExact", () => {
  it("always renders two decimals with a dollar sign", () => {
    expect(formatUsdExact(79)).toBe("$79.00");
    expect(formatUsdExact(79.5)).toBe("$79.50");
    expect(formatUsdExact(1234.56)).toBe("$1,234.56");
  });
});
