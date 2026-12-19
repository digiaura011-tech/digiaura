import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js 16 proxy.ts — optimistic protection for /admin and /account only.
 * Authorization is always re-checked in server actions / route handlers
 * (lib/auth/index.ts requireAdmin / requireUser); this layer just avoids
 * rendering protected pages for unauthenticated or non-admin visitors.
 *
 * /admin/mfa is the one exception inside /admin: an admin session that is
 * still aal1 (password only, no verified TOTP factor yet) is redirected
 * there to enroll — never to the login page — while every other /admin path
 * stays locked until the session reaches aal2 (FR-6.1/FR-6.2).
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return new NextResponse("Service unavailable", { status: 503 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (error || !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const redirect = NextResponse.redirect(loginUrl);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  if (isAdminRoute) {
    if (user.app_metadata?.role !== "admin") {
      return new NextResponse("Forbidden", { status: 403 });
    }
    const { data: levels, error: aalError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const verified = !aalError && levels?.currentLevel === "aal2";
    const onMfaPage = pathname === "/admin/mfa";
    const withCookies = (target: NextResponse) => {
      response.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
      return target;
    };

    if (onMfaPage) {
      // Already verified — nothing to enroll: go to the admin home.
      if (verified) {
        const homeUrl = request.nextUrl.clone();
        homeUrl.pathname = "/admin";
        homeUrl.search = "";
        return withCookies(NextResponse.redirect(homeUrl));
      }
      return response;
    }
    if (!verified) {
      // First admin login: force TOTP enrollment before /admin (FR-6.2).
      const mfaUrl = request.nextUrl.clone();
      mfaUrl.pathname = "/admin/mfa";
      mfaUrl.search = "";
      return withCookies(NextResponse.redirect(mfaUrl));
    }
  }

  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/account", "/account/:path*"],
};
