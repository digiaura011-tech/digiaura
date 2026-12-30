import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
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
    <AuthShell
      eyebrow="My account"
      title="Reset your password"
      intro="Enter the email you used at checkout. We'll send you a link to choose a new password."
      footerVariant="plain"
      footer={
        <Link href="/login" className="font-medium text-aura-600 hover:underline">
          ← Back to sign in
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
