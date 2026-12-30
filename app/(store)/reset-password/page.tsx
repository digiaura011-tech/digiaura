import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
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
    <AuthShell
      eyebrow="My account"
      title="Choose a new password"
      intro={
        <>
          Pick a password you have not used here before. You will be signed in and taken
          to your account.
        </>
      }
      footer={
        <>
          Link not working? Request a new one from{" "}
          <Link href="/forgot-password" className="link">
            forgot your password
          </Link>{" "}
          or contact {SUPPORT_EMAIL}.
        </>
      }
    >
      <ResetPasswordForm code={code} />
    </AuthShell>
  );
}
