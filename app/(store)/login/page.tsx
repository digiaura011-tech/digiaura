import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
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
    <AuthShell
      eyebrow="My account"
      title="Sign in"
      intro={<>See your orders and downloads. Your account is created automatically at checkout.</>}
      footer={
        <>
          Trouble signing in?{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="font-medium text-aura-600 underline underline-offset-4"
          >
            Contact support
          </a>
        </>
      }
    >
      <LoginForm turnstileSiteKey={turnstileSiteKey} next={next} />
    </AuthShell>
  );
}
