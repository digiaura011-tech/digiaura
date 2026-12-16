import { describe, expect, it } from "vitest";
import {
  evaluateAdminAccess,
  hasAdminRole,
  isAal2,
  type AuthUserLike,
} from "@/lib/auth/authorization";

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
