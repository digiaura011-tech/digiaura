import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { NOINDEX_ROBOTS, SUPPORT_EMAIL } from "@/lib/site";

/**
 * `/reset-password` (FR-8.2, T5.2): landing page of the E5 recovery link.
 * The `?code=` from the link is exchanged together with the new password in
 * the server action — the page itself renders no session data.
 */
export const metadata: Metadata = {
  title: "Choose a new password",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

type ResetPasswordPageProps = {
  searchParams: Promise<{ code?: string | string[] }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const code = Array.isArray(params.code) ? params.code[0] : params.code;

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-6 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Your account
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">
          Choose a new password
        </h1>
        <p className="text-sm leading-relaxed text-stone-600">
          Pick a password you have not used here before. You will be signed in and taken
          to your account.
        </p>
      </header>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <ResetPasswordForm code={code} />
      </div>

      <p className="mt-6 text-center text-sm text-stone-600">
        Link not working? Request a new one from{" "}
        <Link
          href="/forgot-password"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          forgot your password
        </Link>{" "}
        or contact {SUPPORT_EMAIL}.
      </p>
    </div>
  );
}
