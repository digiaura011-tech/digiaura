import { describe, expect, it } from "vitest";
import {
  evaluateAdminAccess,
  hasAdminRole,
  isAal2,
  type AuthUserLike,
} from "@/lib/auth/authorization";
import { isSafeRedirectPath, safeRedirectPath } from "@/lib/auth/redirect";
import {
  changePasswordSchema,
  flattenAuthFieldErrors,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

const adminUser = {
  id: "admin-1",
  email: "admin@example.com",
  app_metadata: { role: "admin" },
};

const customerUser = {
  id: "customer-1",
  email: "customer@example.com",
  app_metadata: {},
};

describe("hasAdminRole", () => {
  it("accepts only app_metadata.role === 'admin'", () => {
    expect(hasAdminRole(adminUser)).toBe(true);
    expect(hasAdminRole(customerUser)).toBe(false);
    expect(hasAdminRole({ id: "u", app_metadata: { role: "Admin" } })).toBe(false);
    expect(hasAdminRole({ id: "u", app_metadata: { role: "user" } })).toBe(false);
    expect(hasAdminRole({ id: "u", app_metadata: null })).toBe(false);
    expect(hasAdminRole({ id: "u" })).toBe(false);
    expect(hasAdminRole(null)).toBe(false);
    expect(hasAdminRole(undefined)).toBe(false);
  });

  it("ignores user_metadata (client-writable)", () => {
    const forged = {
      id: "u",
      app_metadata: {},
      user_metadata: { role: "admin" },
    } as AuthUserLike;
    expect(hasAdminRole(forged)).toBe(false);
  });
});

describe("isAal2 / evaluateAdminAccess", () => {
  it("requires an actually verified aal2 session", () => {
    expect(isAal2("aal2")).toBe(true);
    expect(isAal2("aal1")).toBe(false);
    expect(isAal2(null)).toBe(false);

    expect(evaluateAdminAccess(adminUser, "aal2")).toEqual({ ok: true });
  });

  it("rejects an enrolled-but-unverified TOTP session (currentLevel aal1)", () => {
    // After TOTP enrollment the session reports currentLevel 'aal1' and
    // nextLevel 'aal2' until the user actually verifies the code.
    expect(evaluateAdminAccess(adminUser, "aal1")).toEqual({
      ok: false,
      reason: "mfa_required",
    });
    expect(evaluateAdminAccess(adminUser, null)).toEqual({
      ok: false,
      reason: "mfa_required",
    });
  });

  it("rejects unauthenticated visitors and non-admin customers", () => {
    expect(evaluateAdminAccess(null, "aal2")).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(evaluateAdminAccess(customerUser, "aal2")).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });
});

describe("post-login redirect safety (FR-8.5, T5.1)", () => {
  it("accepts only same-origin absolute paths", () => {
    expect(isSafeRedirectPath("/account")).toBe(true);
    expect(isSafeRedirectPath("/")).toBe(true);
    expect(isSafeRedirectPath("/checkout/digital-business-starter-bundle?x=1")).toBe(true);

    expect(isSafeRedirectPath("https://evil.example")).toBe(false);
    expect(isSafeRedirectPath("//evil.example")).toBe(false);
    expect(isSafeRedirectPath("/\\evil.example")).toBe(false);
    expect(isSafeRedirectPath("/account\\..\\..")).toBe(false);
    expect(isSafeRedirectPath("account")).toBe(false);
    expect(isSafeRedirectPath("")).toBe(false);
    expect(isSafeRedirectPath(null)).toBe(false);
    expect(isSafeRedirectPath(undefined)).toBe(false);
  });

  it("falls back to /account for anything unsafe", () => {
    expect(safeRedirectPath("/admin")).toBe("/admin");
    expect(safeRedirectPath("//evil.example")).toBe("/account");
    expect(safeRedirectPath("")).toBe("/account");
    expect(safeRedirectPath(undefined, "/login")).toBe("/login");
  });
});

describe("account form validation (T5.1/T5.2/T5.6)", () => {
  it("login requires an email, a password and a Turnstile token", () => {
    const ok = loginSchema.safeParse({
      email: "  Buyer@Example.COM ",
      password: "secret123",
      turnstileToken: "token",
      next: "/account",
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.email).toBe("buyer@example.com");

    const missing = loginSchema.safeParse({ email: "buyer@example.com", password: "x" });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      const errors = flattenAuthFieldErrors(missing.error);
      expect(errors.turnstileToken).toBeTruthy();
    }

    const badEmail = loginSchema.safeParse({
      email: "not-an-email",
      password: "secret123",
      turnstileToken: "token",
    });
    expect(badEmail.success).toBe(false);

    const crossSiteNext = loginSchema.safeParse({
      email: "buyer@example.com",
      password: "secret123",
      turnstileToken: "token",
      next: "//evil.example",
    });
    expect(crossSiteNext.success).toBe(false);
  });

  it("password reset and change schemas share the 8-character rule", () => {
    expect(forgotPasswordSchema.safeParse({ email: "A@B.CO" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "nope" }).success).toBe(false);

    expect(resetPasswordSchema.safeParse({ password: "short" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: "long-enough" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: "long-enough", code: "abc" }).success).toBe(
      true,
    );

    const change = changePasswordSchema.safeParse({
      currentPassword: "",
      newPassword: "long-enough",
    });
    expect(change.success).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "old-password",
        newPassword: "long-enough",
      }).success,
    ).toBe(true);
  });

  it("flattenAuthFieldErrors keeps only the first message per field", () => {
    const parsed = loginSchema.safeParse({ email: "bad", password: "" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const errors = flattenAuthFieldErrors(parsed.error);
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(Object.keys(errors).every((key) => ["email", "password", "turnstileToken", "next", "form"].includes(key))).toBe(true);
  });
});
