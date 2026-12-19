import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MfaEnrollment } from "@/components/auth/mfa-enrollment";
import { getSessionUser } from "@/lib/auth";
import { decideMfaEnrollment } from "@/lib/auth/mfa";
import { createClient } from "@/lib/supabase/server";
import { NOINDEX_ROBOTS } from "@/lib/site";

/**
 * `/admin/mfa` (FR-6.1/FR-6.2, T6.2): forced TOTP enrollment for admins.
 * proxy.ts routes aal1 admin sessions here (and only here) under /admin;
 * verifying the code lifts the session to aal2 and unlocks /admin. The
 * authoritative re-check for every admin action stays in requireAdmin().
 */
export const metadata: Metadata = {
  title: "Set up two-factor authentication",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

export default async function AdminMfaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin/mfa");
  // Defense in depth: proxy.ts already answers 403 for non-admins.
  if (user.app_metadata?.role !== "admin") redirect("/");

  const supabase = await createClient();
  const [{ data: levels }, { data: factors }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const hasVerifiedFactor = (factors?.all ?? []).some(
    (factor) => factor.factor_type === "totp" && factor.status === "verified",
  );
  const action = decideMfaEnrollment({
    hasAdminRole: true,
    currentLevel: levels?.currentLevel ?? null,
    hasVerifiedFactor,
  });

  if (action === "already_verified") redirect("/admin");
  // action is "enroll" or "verify" ("forbidden" cannot happen: role checked).

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-6 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Admin security
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">
          Two-factor authentication
        </h1>
        <p className="text-sm leading-relaxed text-stone-600">
          Admin accounts must confirm a code from an authenticator app on every
          sign-in.{" "}
          {action === "verify"
            ? "Your app is already set up — enter the current code to continue."
            : "Scan the QR code below with Google Authenticator, Authy, 1Password or similar, then enter the 6-digit code."}
        </p>
      </header>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <MfaEnrollment mode={action === "verify" ? "verify" : "enroll"} />
      </div>
    </div>
  );
}
