/**
 * Pure MFA-enrollment decisions for the admin area (FR-6.1 / FR-6.2,
 * plan.md M6 T6.2). No I/O — unit-testable like lib/auth/authorization.ts.
 *
 * An admin session starts at aal1 (password only). Until a TOTP factor is
 * actually verified, /admin is unreachable: proxy.ts routes the session to
 * /admin/mfa instead, and requireAdmin() keeps returning "mfa_required" for
 * every admin server action (lib/auth/index.ts).
 */
import { isAal2 } from "./authorization";

export type MfaEnrollmentAction =
  /** Not an admin — never show the enrollment UI. */
  | "forbidden"
  /** Session already verified (aal2) — nothing to do, go to /admin. */
  | "already_verified"
  /** A verified TOTP factor exists but this session is still aal1 — just verify. */
  | "verify"
  /** No verified factor yet — enroll a fresh TOTP factor, then verify. */
  | "enroll";

export function decideMfaEnrollment(input: {
  hasAdminRole: boolean;
  currentLevel: string | null | undefined;
  hasVerifiedFactor: boolean;
}): MfaEnrollmentAction {
  if (!input.hasAdminRole) return "forbidden";
  if (isAal2(input.currentLevel)) return "already_verified";
  return input.hasVerifiedFactor ? "verify" : "enroll";
}

export type TotpFactorLike = {
  id: string;
  factor_type: string;
  status: string;
};

/**
 * Pick the factor id used for the aal1 → aal2 challenge. `verify` mode needs
 * this id before `challengeAndVerify()` can run — without it the Verify button
 * has nothing to submit and stays disabled.
 */
export function findVerifiedTotpFactorId(
  factors: readonly TotpFactorLike[] | null | undefined,
): string | null {
  const factor = (factors ?? []).find(
    (item) => item.factor_type === "totp" && item.status === "verified",
  );
  return factor?.id ?? null;
}
