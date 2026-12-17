"use server";

import { cookies, headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { clientIpFromForwardedFor } from "@/lib/checkout/ip";
import {
  mintProofUploadUrlCore,
  requestCheckoutOtpCore,
  startOrderCore,
  submitCheckoutCore,
} from "@/lib/checkout/service";
import { CHECKOUT_COOKIE_NAME } from "@/lib/checkout/session";
import { getEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Checkout server actions (M3: T3.2, T3.5, T3.6, T3.9, T3.10). Thin wrappers
 * around lib/checkout/service.ts: they read request cookies/headers, obtain the
 * service-role client, and set the signed checkout cookie. All validation and
 * writes happen server-side in the core modules.
 */

export type StartOrderActionResult =
  | {
      ok: true;
      orderId: string;
      orderNo: string;
      productTitle: string;
      amountUsd: number;
    }
  | { ok: false; message: string };

export type MintUploadActionResult =
  | { ok: true; path: string; token: string }
  | { ok: false; message: string };

export type RequestOtpActionResult =
  | { ok: true; expiresAt: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type SubmitCheckoutActionResult =
  | { ok: true; orderNo: string; redirect: string }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      code?: string;
    };

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

async function readCheckoutCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(CHECKOUT_COOKIE_NAME)?.value ?? null;
}

async function requestIp(): Promise<string> {
  const headerStore = await headers();
  return clientIpFromForwardedFor(
    headerStore.get("x-forwarded-for"),
    headerStore.get("x-real-ip"),
  );
}

export async function startOrder(input: {
  slug: string;
}): Promise<StartOrderActionResult> {
  if (!input || typeof input.slug !== "string" || input.slug.length === 0 || input.slug.length > 200) {
    return { ok: false, message: "This product is not available." };
  }

  try {
    const [env, admin, sessionCookie, ip, user] = await Promise.all([
      Promise.resolve(getEnv()),
      Promise.resolve(createAdminClient()),
      readCheckoutCookie(),
      requestIp(),
      getSessionUser(),
    ]);

    const result = await startOrderCore(admin, {
      slug: input.slug,
      sessionCookie,
      userId: user?.id ?? null,
      ip,
      cookieSecret: env.COOKIE_SECRET,
    });
    if (!result.ok) return { ok: false, message: result.message };

    const store = await cookies();
    store.set(CHECKOUT_COOKIE_NAME, result.cookieValue, cookieOptions(result.cookieMaxAge));

    return {
      ok: true,
      orderId: result.orderId,
      orderNo: result.orderNo,
      productTitle: result.productTitle,
      amountUsd: result.amountUsd,
    };
  } catch {
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function mintProofUploadUrl(input: {
  orderId: string;
  ext: string;
}): Promise<MintUploadActionResult> {
  if (
    !input ||
    typeof input.orderId !== "string" ||
    typeof input.ext !== "string" ||
    input.orderId.length === 0 ||
    input.orderId.length > 64 ||
    input.ext.length > 8
  ) {
    return { ok: false, message: "Unsupported image type. Upload a JPG, PNG or WebP file." };
  }

  try {
    const env = getEnv();
    const admin = createAdminClient();
    const [sessionCookie, user] = await Promise.all([
      readCheckoutCookie(),
      getSessionUser(),
    ]);

    const result = await mintProofUploadUrlCore(admin, {
      orderId: input.orderId,
      ext: input.ext,
      sessionCookie,
      userId: user?.id ?? null,
      cookieSecret: env.COOKIE_SECRET,
    });
    if (!result.ok) return { ok: false, message: result.message };
    return { ok: true, path: result.path, token: result.token };
  } catch {
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function requestOtp(input: {
  orderId: string;
  fullName?: string;
  email?: string;
  phone?: string;
}): Promise<RequestOtpActionResult> {
  if (!input || typeof input.orderId !== "string" || input.orderId.length === 0) {
    return { ok: false, message: "Your checkout session has expired. Please reload the page." };
  }

  try {
    const [env, admin, sessionCookie, ip, user] = await Promise.all([
      Promise.resolve(getEnv()),
      Promise.resolve(createAdminClient()),
      readCheckoutCookie(),
      requestIp(),
      getSessionUser(),
    ]);

    const result = await requestCheckoutOtpCore(admin, {
      rawInput: {
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
      },
      orderId: input.orderId,
      sessionCookie,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      ip,
      cookieSecret: env.COOKIE_SECRET,
      otpSecret: env.OTP_HMAC_SECRET,
      adminEmails: env.ADMIN_EMAILS,
    });
    if (!result.ok) {
      return { ok: false, message: result.message, fieldErrors: result.fieldErrors };
    }
    return { ok: true, expiresAt: result.expiresAt };
  } catch {
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

export async function submitCheckout(
  input: Record<string, unknown>,
): Promise<SubmitCheckoutActionResult> {
  if (!input || typeof input.orderId !== "string" || input.orderId.length === 0) {
    return { ok: false, message: "Your checkout session has expired. Please reload the page." };
  }

  try {
    const [env, admin, sessionCookie, ip, user] = await Promise.all([
      Promise.resolve(getEnv()),
      Promise.resolve(createAdminClient()),
      readCheckoutCookie(),
      requestIp(),
      getSessionUser(),
    ]);

    const orderId = input.orderId;
    const result = await submitCheckoutCore({
      admin,
      rawInput: input,
      orderId,
      sessionCookie,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      ip,
      cookieSecret: env.COOKIE_SECRET,
      otpSecret: env.OTP_HMAC_SECRET,
      turnstileSecret: env.TURNSTILE_SECRET_KEY ?? "",
      adminEmails: env.ADMIN_EMAILS,
      siteUrl: env.NEXT_PUBLIC_SITE_URL,
    });

    if (!result.ok) {
      return {
        ok: false,
        message: result.message,
        fieldErrors: result.fieldErrors,
        code: result.code,
      };
    }

    // Start the customer session after the order is safely committed:
    //  - new account      -> password sign-in with the password supplied at checkout
    //  - existing account -> silent sign-in using a service-role-minted magic link
    //    token verified immediately on the server (OTP already proved inbox ownership)
    //  - logged-in user   -> session unchanged
    let sessionStarted = true;
    try {
      const supabase = await createClient();
      if (result.session.type === "new") {
        const signIn = await supabase.auth.signInWithPassword({
          email: result.session.email,
          password: result.session.password,
        });
        sessionStarted = !signIn.error;
      } else if (result.session.type === "existing") {
        const link = await admin.auth.admin.generateLink({
          type: "magiclink",
          email: result.session.email,
        });
        const tokenHash = link.data?.properties?.hashed_token;
        if (link.error || !tokenHash) {
          sessionStarted = false;
        } else {
          const verify = await supabase.auth.verifyOtp({
            type: "magiclink",
            token_hash: tokenHash,
          });
          sessionStarted = !verify.error;
        }
      }
    } catch {
      sessionStarted = false;
    }
    if (!sessionStarted) {
      console.error(`[checkout] session start failed after order ${result.orderId}`);
    }

    const store = await cookies();
    store.delete(CHECKOUT_COOKIE_NAME);

    return {
      ok: true,
      orderNo: result.orderNo,
      redirect: sessionStarted ? "/account" : "/login",
    };
  } catch {
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}
