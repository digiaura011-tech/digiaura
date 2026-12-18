import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { getSessionUser } from "@/lib/auth";
import { NOINDEX_ROBOTS } from "@/lib/site";

/**
 * `/forgot-password` (FR-8.2, T5.2): starts the E5 recovery email through
 * Supabase Auth. Already-signed-in visitors do not need it.
 */
export const metadata: Metadata = {
  title: "Reset your password",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const user = await getSessionUser();
  if (user) redirect("/account");

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-6 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Your account
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">
          Forgot your password?
        </h1>
        <p className="text-sm leading-relaxed text-stone-600">
          Enter the email address you used at checkout and we will send you a link to
          choose a new password.
        </p>
      </header>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <ForgotPasswordForm />
      </div>

      <p className="mt-6 text-center text-sm text-stone-600">
        Remembered it?{" "}
        <Link
          href="/login"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
