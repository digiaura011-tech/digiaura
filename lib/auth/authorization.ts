/**
 * Pure authorization rules shared by the proxy (optimistic) and server-side
 * guards (authoritative). No server-only imports so this module is unit-testable.
 *
 * Admin = app_metadata.role === "admin" (settable only by service role)
 *         AND session authenticator assurance level === "aal2" (MFA verified).
 */

export type AuthUserLike =
  | {
      id: string;
      email?: string | null;
      app_metadata?: Record<string, unknown> | null;
    }
  | null
  | undefined;

export type AdminAccessFailure = "unauthenticated" | "forbidden" | "mfa_required";
export type AdminAccessDecision =
  | { ok: true }
  | { ok: false; reason: AdminAccessFailure };

export function hasAdminRole(user: AuthUserLike): boolean {
  return user?.app_metadata?.role === "admin";
}

/** Only an actually verified aal2 session counts; aal1 (enrolled, not verified) is not enough. */
export function isAal2(currentLevel: string | null | undefined): boolean {
  return currentLevel === "aal2";
}

/**
 * Evaluates admin access. An enrolled-but-unverified TOTP session reports
 * currentLevel "aal1" (nextLevel "aal2") and is rejected with "mfa_required".
 */
export function evaluateAdminAccess(
  user: AuthUserLike,
  currentLevel: string | null | undefined,
): AdminAccessDecision {
  if (!user) {
    return { ok: false, reason: "unauthenticated" };
  }
  if (!hasAdminRole(user)) {
    return { ok: false, reason: "forbidden" };
  }
  if (!isAal2(currentLevel)) {
    return { ok: false, reason: "mfa_required" };
  }
  return { ok: true };
}
