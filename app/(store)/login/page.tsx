import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getSessionUser } from "@/lib/auth";
import { isSafeRedirectPath } from "@/lib/auth/redirect";
import { NOINDEX_ROBOTS, SUPPORT_EMAIL } from "@/lib/site";

/**
 * `/login` (FR-8.2, T5.1): email + password + Turnstile with a DB-backed
 * per-IP limit. Already-signed-in visitors move straight on; `next` is only
 * ever a local path.
 */
export const metadata: Metadata = {
  title: "Sign in",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

type LoginPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextRaw = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = isSafeRedirectPath(nextRaw) ? nextRaw : undefined;

  const user = await getSessionUser();
  if (user) redirect(next ?? "/account");

  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-6 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Your account
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Sign in</h1>
        <p className="text-sm leading-relaxed text-stone-600">
          Sign in to see your orders and downloads. New here? Your account is created
          automatically at checkout.
        </p>
      </header>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <LoginForm turnstileSiteKey={turnstileSiteKey} next={next} />
      </div>

      <p className="mt-6 text-center text-sm text-stone-600">
        Trouble signing in?{" "}
        <Link
          href="/contact"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Contact support
        </Link>{" "}
        ({SUPPORT_EMAIL}).
      </p>
    </div>
  );
}
