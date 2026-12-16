import "server-only";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { evaluateAdminAccess } from "./authorization";

export type SessionGuardResult =
  | { ok: true; user: User }
  | { ok: false; status: 401; reason: "unauthenticated" };

export type AdminGuardResult =
  | { ok: true; user: User; currentLevel: "aal2" }
  | {
      ok: false;
      status: 401 | 403;
      reason: "unauthenticated" | "forbidden" | "mfa_required";
    };

/** Returns the verified session user (auth server checked) or null. */
export async function getSessionUser(): Promise<User | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}

/** Customer route guard (e.g. /account). */
export async function requireUser(): Promise<SessionGuardResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, status: 401, reason: "unauthenticated" };
  return { ok: true, user };
}

/**
 * Authoritative admin guard: verified user + app_metadata.role === "admin" +
 * current session assurance level === "aal2". Re-check in every admin server
 * action and route handler — never rely on proxy.ts alone.
 */
export async function requireAdmin(): Promise<AdminGuardResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { ok: false, status: 401, reason: "unauthenticated" };
  }

  if (user.app_metadata?.role !== "admin") {
    return { ok: false, status: 403, reason: "forbidden" };
  }

  const { data: levels, error: aalError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const decision = evaluateAdminAccess(
    user,
    aalError ? null : (levels?.currentLevel ?? null),
  );
  if (!decision.ok) {
    return {
      ok: false,
      status: decision.reason === "unauthenticated" ? 401 : 403,
      reason: decision.reason,
    };
  }

  return { ok: true, user, currentLevel: "aal2" };
}
