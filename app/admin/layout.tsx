import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/auth/logout-button";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, SITE_NAME } from "@/lib/site";

/**
 * `/admin` shell (FR-6.1, T6.3): the authoritative guard (role + aal2) on
 * top of proxy.ts, the section nav with the live pending-count badge, and
 * noindex (page metadata here + `X-Robots-Tag` header in next.config.ts).
 *
 * `/admin/mfa` deliberately lives outside this tree (route group
 * `app/(admin-mfa)/`, same URL) so an aal1 admin can render it without this
 * guard redirect-looping back to it.
 */
export const metadata: Metadata = {
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

const ADMIN_NAV = [
  { label: "Queue", href: "/admin" },
  { label: "Products", href: "/admin/products" },
  { label: "Categories", href: "/admin/categories" },
  { label: "Payment methods", href: "/admin/payment-methods" },
] as const;

/** Live count for the nav badge — a failed count just hides the badge. */
async function loadPendingCount(): Promise<number | null> {
  try {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) throw error;
    return count ?? 0;
  } catch (error) {
    console.error(
      `[admin] pending count failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/**
 * FR-6.7 zero-active banner: with no active payment method checkout cannot
 * take orders, so every admin page carries the warning until one is active.
 * A failed count just hides the banner.
 */
async function loadActiveMethodCount(): Promise<number | null> {
  try {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("payment_methods")
      .select("id", { count: "exact", head: true })
      .eq("active", true);
    if (error) throw error;
    return count ?? 0;
  } catch (error) {
    console.error(
      `[admin] active method count failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const guard = await requireAdmin();
  if (!guard.ok) {
    if (guard.reason === "unauthenticated") redirect("/login?next=/admin");
    if (guard.reason === "mfa_required") redirect("/admin/mfa");
    // Role missing — proxy.ts already answers 403; defense in depth here.
    redirect("/");
  }

  const pending = await loadPendingCount();
  const activeMethods = await loadActiveMethodCount();

  return (
    <div className="min-h-screen bg-stone-100">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-amber-700">
              {SITE_NAME}
            </span>
            <span className="text-sm font-medium text-stone-500">Admin</span>
          </div>

          <nav aria-label="Admin sections" className="flex flex-wrap items-center gap-1 text-sm">
            {ADMIN_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-900"
              >
                {item.label}
                {item.href === "/admin" && pending !== null && pending > 0 ? (
                  <span
                    className="ml-2 inline-flex items-center rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white"
                    aria-label={`${pending} orders pending review`}
                  >
                    {pending}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-stone-500 sm:inline">
              {guard.user.email}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>

      {activeMethods === 0 ? (
        <div role="alert" className="border-b border-red-200 bg-red-50">
          <div className="mx-auto max-w-6xl px-4 py-2.5 text-sm font-medium text-red-800 sm:px-6">
            No active payment methods — checkout is unusable.{" "}
            <Link
              href="/admin/payment-methods"
              className="font-semibold underline decoration-red-600 decoration-2 underline-offset-2 hover:text-red-900"
            >
              Manage payment methods
            </Link>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
