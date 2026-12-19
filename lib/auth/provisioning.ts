/**
 * Pure admin-provisioning core (FR-6.2, plan.md M6 T6.1). Used by
 * scripts/promote-admin.ts; the allowlist decides who *may* be promoted and
 * is never an authorization input (FR-8.6) — authorization always reads
 * app_metadata.role in lib/auth/authorization.ts.
 */
import { isAllowlistedAdminEmail } from "@/lib/checkout/admin-email";

export type ProvisioningUser = {
  id: string;
  app_metadata?: Record<string, unknown> | null;
};

export type PromoteAdminResult =
  | { ok: true; changed: boolean }
  | { ok: false; reason: "not_allowlisted" | "not_found"; message: string };

/** Merges role: "admin" into the existing app_metadata — nothing else is touched. */
export function withAdminRole(
  existing: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return { ...(existing ?? {}), role: "admin" };
}

/**
 * Promotes `email` to app_metadata.role = "admin" if (and only if) it is on
 * the ADMIN_EMAILS provisioning allowlist and an auth user exists for it.
 * The role can only be written with the service role — this function receives
 * its I/O from the caller so the rules stay unit-testable.
 */
export async function promoteAdmin(input: {
  email: string;
  allowlistCsv: string | null | undefined;
  findUserByEmail: (email: string) => Promise<ProvisioningUser | null>;
  updateUser: (
    userId: string,
    appMetadata: Record<string, unknown>,
  ) => Promise<void>;
}): Promise<PromoteAdminResult> {
  const email = input.email.trim().toLowerCase();
  if (!isAllowlistedAdminEmail(email, input.allowlistCsv)) {
    return {
      ok: false,
      reason: "not_allowlisted",
      message: `${email} is not in ADMIN_EMAILS — refusing to promote (allowlist is provisioning-only, never authorization).`,
    };
  }

  const user = await input.findUserByEmail(email);
  if (!user) {
    return {
      ok: false,
      reason: "not_found",
      message: `No auth user found for ${email}. The account is created at checkout — ask them to sign in once, then re-run.`,
    };
  }

  if (user.app_metadata?.role === "admin") {
    return { ok: true, changed: false };
  }

  await input.updateUser(user.id, withAdminRole(user.app_metadata));
  return { ok: true, changed: true };
}
