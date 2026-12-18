/**
 * Password cores for the account area (FR-5.6 / FR-8.2, T5.2/T5.6).
 *
 * Pure Supabase-Auth logic with an injectable client so both the server
 * actions (`actions/auth.ts`) and the integration tests exercise the same
 * code path — no `next/headers` imports here.
 *
 * Two flows:
 *  - `resetPasswordCore` — E5 recovery: exchange the `?code=` from the
 *    recovery link (PKCE, `@supabase/ssr` stores the verifier cookie when the
 *    link was requested) and set the new password. A used/expired link has
 *    neither code nor session → `link_invalid`.
 *  - `changePasswordCore` — signed-in change: re-verify the **current**
 *    password first (FR-5.6), then `updateUser`. Accounts without a password
 *    recover through `/forgot-password` instead.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type PasswordChangeOutcome =
  | { ok: true }
  | { ok: false; code: "wrong_current" | "failed" };

export type PasswordResetOutcome =
  | { ok: true }
  | { ok: false; code: "link_invalid" | "failed" };

/** Verify the current password, then set the new one (FR-5.6). */
export async function changePasswordCore(params: {
  supabase: SupabaseClient;
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<PasswordChangeOutcome> {
  const { supabase, email, currentPassword, newPassword } = params;

  const verify = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (verify.error) return { ok: false, code: "wrong_current" };

  const updated = await supabase.auth.updateUser({ password: newPassword });
  if (updated.error || !updated.data.user) return { ok: false, code: "failed" };
  return { ok: true };
}

/**
 * Exchange the recovery `code` (when present) and set the new password.
 * If the code was already exchanged in this browser the existing session is
 * reused; with neither code nor session the link is treated as spent/expired.
 */
export async function resetPasswordCore(params: {
  supabase: SupabaseClient;
  password: string;
  code?: string | null;
}): Promise<PasswordResetOutcome> {
  const { supabase, password, code } = params;

  if (code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code);
    if (exchanged.error) {
      const existing = await supabase.auth.getSession();
      if (!existing.data.session) return { ok: false, code: "link_invalid" };
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: "link_invalid" };

  const updated = await supabase.auth.updateUser({ password });
  if (updated.error || !updated.data.user) {
    // With a live session a rejected update is a generic failure; without one
    // the link was spent or expired. Never leak which address exists.
    const after = await supabase.auth.getUser();
    return after.data.user
      ? { ok: false, code: "failed" }
      : { ok: false, code: "link_invalid" };
  }
  return { ok: true };
}
