/**
 * Shared admin server-action context (plan.md M6 T6.7/T6.8).
 *
 * Every admin mutation re-checks the authoritative guard in the action
 * itself — never proxy.ts or the layout alone (specs.md FR-6.1): verified
 * user + `app_metadata.role === 'admin'` + AAL2, then the service-role
 * client plus the acting admin's email (for `reviewed_by`-style audit
 * fields).
 */
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const ADMIN_CONTEXT_MESSAGES = {
  unauthenticated: "Your session expired — sign in again.",
  forbidden: "Not authorized.",
} as const;

export type AdminContext =
  | { ok: true; admin: ReturnType<typeof createAdminClient>; email: string }
  | { ok: false; message: string };

export async function adminContext(): Promise<AdminContext> {
  const guard = await requireAdmin();
  if (!guard.ok) {
    return {
      ok: false,
      message:
        guard.reason === "unauthenticated"
          ? ADMIN_CONTEXT_MESSAGES.unauthenticated
          : ADMIN_CONTEXT_MESSAGES.forbidden,
    };
  }
  return {
    ok: true,
    admin: createAdminClient(),
    email: guard.user.email ?? guard.user.id,
  };
}
