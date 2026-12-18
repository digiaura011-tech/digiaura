"use server";

import { headers } from "next/headers";
import { changePasswordCore, resetPasswordCore } from "@/lib/auth/password";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { clientIpFromForwardedFor } from "@/lib/checkout/ip";
import { getEnv } from "@/lib/env";
import { hitDbRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  LOGIN_MESSAGES,
  PASSWORD_CHANGE_MESSAGES,
  PASSWORD_RESET_MESSAGES,
  changePasswordSchema,
  flattenAuthFieldErrors,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

/**
 * Account server actions (M5: T5.1 /login, T5.2 password reset, T5.6 change
 * password + logout). Thin wrappers: request cookies/headers in, validation and
 * rate limits on the server, Supabase Auth as the identity provider.
 *
 * Navigation follows the checkout pattern: actions **return** `{ ok, redirect }`
 * and the client calls `window.location.assign` — no `redirect()` signals to
 * swallow inside try/catch.
 */

export type AuthActionResult =
  | { ok: true; redirect: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type ResetRequestActionResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type ResetPasswordActionResult =
  | { ok: true; redirect: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type ChangePasswordActionResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type LogoutActionResult = { ok: true; redirect: string };

/** DB-backed login limit (FR-8.7, T5.1): 10 attempts / 15 min per IP. */
const LOGIN_RATE_WINDOW_SECONDS = 900;
const LOGIN_RATE_LIMIT = 10;

async function requestIp(): Promise<string> {
  const headerStore = await headers();
  return clientIpFromForwardedFor(
    headerStore.get("x-forwarded-for"),
    headerStore.get("x-real-ip"),
  );
}

/**
 * Email + password sign-in with Turnstile and a DB-backed per-IP limit
 * (FR-8.2 / FR-8.7, T5.1). On success the visitor is redirected to a **local**
 * destination (`next` is validated — never another origin).
 */
export async function login(input: unknown): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: LOGIN_MESSAGES.invalid,
      fieldErrors: flattenAuthFieldErrors(parsed.error),
    };
  }

  const { email, password, turnstileToken, next } = parsed.data;
  let result: AuthActionResult = { ok: false, message: LOGIN_MESSAGES.generic };

  try {
    const env = getEnv();
    const admin = createAdminClient();
    const ip = await requestIp();

    // DB-backed limit first (service-role only RPC) — every attempt counts.
    const limit = await hitDbRateLimit(admin, {
      bucket: `login:ip:${ip}`,
      windowSeconds: LOGIN_RATE_WINDOW_SECONDS,
      limit: LOGIN_RATE_LIMIT,
    });
    if (!limit.allowed) {
      result = { ok: false, message: LOGIN_MESSAGES.rateLimited };
    } else {
      const turnstile = await verifyTurnstile({
        token: turnstileToken,
        secretKey: env.TURNSTILE_SECRET_KEY ?? "",
        remoteIp: ip,
      });
      if (!turnstile.ok) {
        result = {
          ok: false,
          message: LOGIN_MESSAGES.turnstile,
          fieldErrors: { turnstileToken: LOGIN_MESSAGES.turnstile },
        };
      } else {
        const supabase = await createClient();
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          // Same message for unknown email and wrong password (no enumeration).
          result = { ok: false, message: LOGIN_MESSAGES.credentials };
        } else {
          result = { ok: true, redirect: safeRedirectPath(next) };
        }
      }
    }
  } catch {
    result = { ok: false, message: LOGIN_MESSAGES.generic };
  }

  return result;
}

/**
 * Start the E5 password-reset flow. Always the same answer, whether or not the
 * address exists (FR-8.2 / FR-8.1 — recovery replaces confirmation links).
 */
export async function requestPasswordReset(
  input: unknown,
): Promise<ResetRequestActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Enter a valid email address.",
      fieldErrors: flattenAuthFieldErrors(parsed.error),
    };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://digiaura.digital"}/reset-password`,
    });
    // Network/config errors are logged, never shown — they would confirm that
    // the address has an account.
    if (error) console.error(`[auth] resetPasswordForEmail failed: ${error.message}`);
    return { ok: true };
  } catch (error) {
    console.error(
      `[auth] password reset failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: true };
  }
}

/**
 * Set a new password from the recovery link's session (E5 landing on
 * `/reset-password`). Requires the session Supabase created from the link —
 * a used/expired link has none and gets the generic message.
 */
export async function resetPassword(input: unknown): Promise<ResetPasswordActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Enter a new password.",
      fieldErrors: flattenAuthFieldErrors(parsed.error),
    };
  }

  let result: ResetPasswordActionResult = {
    ok: false,
    message: PASSWORD_RESET_MESSAGES.linkInvalid,
  };

  try {
    const supabase = await createClient();
    const outcome = await resetPasswordCore({
      supabase,
      password: parsed.data.password,
      code: parsed.data.code || null,
    });
    if (outcome.ok) {
      result = { ok: true, redirect: "/account" };
    } else if (outcome.code === "failed") {
      result = { ok: false, message: PASSWORD_RESET_MESSAGES.generic };
    }
  } catch {
    result = { ok: false, message: PASSWORD_RESET_MESSAGES.generic };
  }

  return result;
}

/**
 * Change password while signed in — the **current** password is required
 * (FR-5.6, T5.6). Accounts that somehow have no password recover through
 * `/forgot-password` (E5), which sets one without knowing the current value.
 */
export async function changePassword(
  input: unknown,
): Promise<ChangePasswordActionResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Enter your current and new password.",
      fieldErrors: flattenAuthFieldErrors(parsed.error),
    };
  }

  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    return {
      ok: false,
      message: PASSWORD_CHANGE_MESSAGES.sameAsCurrent,
      fieldErrors: { newPassword: PASSWORD_CHANGE_MESSAGES.sameAsCurrent },
    };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user?.email) {
      return { ok: false, message: "Sign in again to change your password." };
    }

    const outcome = await changePasswordCore({
      supabase,
      email: user.email,
      currentPassword,
      newPassword,
    });
    if (!outcome.ok) {
      const message =
        outcome.code === "wrong_current"
          ? PASSWORD_CHANGE_MESSAGES.wrongCurrent
          : PASSWORD_CHANGE_MESSAGES.generic;
      return {
        ok: false,
        message,
        fieldErrors:
          outcome.code === "wrong_current"
            ? { currentPassword: PASSWORD_CHANGE_MESSAGES.wrongCurrent }
            : undefined,
      };
    }
    return { ok: true };
  } catch (error) {
    console.error(
      `[auth] change password failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ok: false, message: PASSWORD_CHANGE_MESSAGES.generic };
  }
}

/** Sign out and return to the storefront (FR-5.6). */
export async function logout(): Promise<LogoutActionResult> {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (error) {
    console.error(
      `[auth] sign out failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { ok: true, redirect: "/" };
}
