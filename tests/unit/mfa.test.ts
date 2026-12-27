import { describe, expect, it } from "vitest";
import { decideMfaEnrollment, findVerifiedTotpFactorId } from "@/lib/auth/mfa";

describe("decideMfaEnrollment (T6.2)", () => {
  it("forbids non-admins regardless of session level", () => {
    expect(
      decideMfaEnrollment({ hasAdminRole: false, currentLevel: "aal2", hasVerifiedFactor: true }),
    ).toBe("forbidden");
    expect(
      decideMfaEnrollment({ hasAdminRole: false, currentLevel: "aal1", hasVerifiedFactor: false }),
    ).toBe("forbidden");
  });

  it("sends an already-verified (aal2) admin straight to /admin", () => {
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: "aal2", hasVerifiedFactor: true }),
    ).toBe("already_verified");
    // aal2 without a listed factor still counts — the session itself is verified
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: "aal2", hasVerifiedFactor: false }),
    ).toBe("already_verified");
  });

  it("routes an aal1 admin to verify when a verified factor exists", () => {
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: "aal1", hasVerifiedFactor: true }),
    ).toBe("verify");
    // a fresh session for an enrolled user still starts at aal1
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: null, hasVerifiedFactor: true }),
    ).toBe("verify");
  });

  it("forces enrollment for an aal1 admin with no verified factor", () => {
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: "aal1", hasVerifiedFactor: false }),
    ).toBe("enroll");
    expect(
      decideMfaEnrollment({ hasAdminRole: true, currentLevel: null, hasVerifiedFactor: false }),
    ).toBe("enroll");
  });
});

describe("findVerifiedTotpFactorId (T6.2 verify mode)", () => {
  it("returns the id of the verified TOTP factor", () => {
    expect(
      findVerifiedTotpFactorId([
        { id: "f-verified", factor_type: "totp", status: "verified" },
      ]),
    ).toBe("f-verified");
  });

  it("ignores unverified TOTP factors and non-TOTP factors", () => {
    expect(
      findVerifiedTotpFactorId([
        { id: "f-unverified", factor_type: "totp", status: "unverified" },
        { id: "f-phone", factor_type: "phone", status: "verified" },
      ]),
    ).toBeNull();
    expect(
      findVerifiedTotpFactorId([
        { id: "f-unverified", factor_type: "totp", status: "unverified" },
        { id: "f-verified", factor_type: "totp", status: "verified" },
      ]),
    ).toBe("f-verified");
  });

  it("returns null when there are no factors", () => {
    expect(findVerifiedTotpFactorId([])).toBeNull();
    expect(findVerifiedTotpFactorId(null)).toBeNull();
    expect(findVerifiedTotpFactorId(undefined)).toBeNull();
  });
});
