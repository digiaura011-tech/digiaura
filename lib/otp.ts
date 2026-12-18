import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailSender } from "@/lib/email/hooks";
import { createResendSender } from "@/lib/email/resend";
import { hitDbRateLimit } from "@/lib/rate-limit";

/**
 * Checkout email OTP (FR-4.6, T3.6 + T3.7).
 *
 *  - 6-digit code, HMAC-SHA256 keyed hash bound to (order_id, email, code)
 *    with OTP_HMAC_SECRET — the raw code is never stored.
 *  - 10-minute TTL, max 5 verification attempts via the atomic
 *    `otp_claim_attempt` RPC (increment-and-check in one statement).
 *  - Single use: the matching row is deleted with `RETURNING id`, so a
 *    concurrent second verification gets zero rows and is rejected.
 *  - Request rate limits are DB-backed: 3 per email per 10 min, 10 per IP per
 *    10 min, plus a global daily cap (default 60, `OTP_GLOBAL_DAILY_CAP`).
 *
 * Pure crypto helpers are exported for unit tests; DB functions accept a
 * service-role SupabaseClient and an injectable email sender.
 */

export const OTP_CODE_LENGTH = 6;
export const OTP_TTL_MINUTES = 10;
export const OTP_TTL_MS = OTP_TTL_MINUTES * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_EMAIL_LIMIT = 3;
export const OTP_EMAIL_WINDOW_SECONDS = 600;
export const OTP_IP_LIMIT = 10;
export const OTP_IP_WINDOW_SECONDS = 600;
export const OTP_GLOBAL_WINDOW_SECONDS = 24 * 60 * 60;
export const DEFAULT_OTP_GLOBAL_DAILY_CAP = 60;

export function otpGlobalDailyCap(): number {
  const parsed = Number.parseInt(process.env.OTP_GLOBAL_DAILY_CAP ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_OTP_GLOBAL_DAILY_CAP;
}

export function normalizeOtpEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** 6-digit numeric code with a CSPRNG. */
export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(OTP_CODE_LENGTH, "0");
}

/**
 * Keyed hash bound to the order id and the normalized email, so a code for
 * one order/email can never validate another.
 */
export function hashOtpCode(params: {
  code: string;
  orderId: string;
  email: string;
  secret: string;
}): string {
  return createHmac("sha256", params.secret)
    .update(`${params.orderId}:${normalizeOtpEmail(params.email)}:${params.code}`)
    .digest("hex");
}

/** Constant-time comparison of the computed hash with the stored hash. */
export function otpCodeMatches(params: {
  code: string;
  orderId: string;
  email: string;
  expectedHash: string;
  secret: string;
}): boolean {
  const actual = Buffer.from(
    hashOtpCode({
      code: params.code,
      orderId: params.orderId,
      email: params.email,
      secret: params.secret,
    }),
    "hex",
  );
  let expected: Buffer;
  try {
    expected = Buffer.from(params.expectedHash, "hex");
  } catch {
    return false;
  }
  if (actual.length === 0 || actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export type RequestOtpResult =
  | { ok: true; expiresAt: string }
  | {
      ok: false;
      code: "rate_limited" | "global_cap" | "not_found" | "error";
      message: string;
    };

const RATE_LIMITED_MESSAGE =
  "Too many verification code requests. Please wait a few minutes and try again.";
const GLOBAL_CAP_MESSAGE =
  "Verification codes are temporarily unavailable. Please try again later.";
const ORDER_CLOSED_MESSAGE = "Your checkout session has expired. Please reload the page.";

/**
 * Creates (or replaces) the OTP for an awaiting_payment order and sends E0 via
 * the email hook. Caller must have verified the order is bound to this browser
 * session or logged-in user.
 */
export async function requestOtpCore(
  admin: SupabaseClient,
  params: {
    orderId: string;
    email: string;
    ip: string;
    secret: string;
    globalCap?: number;
    sendEmail?: EmailSender;
    now?: Date;
  },
): Promise<RequestOtpResult> {
  const email = normalizeOtpEmail(params.email);
  const now = params.now ?? new Date();
  const sendEmail = params.sendEmail ?? createResendSender({ client: admin });
  const globalCap = params.globalCap ?? otpGlobalDailyCap();

  try {
    const orderResult = await admin
      .from("orders")
      .select("id, status")
      .eq("id", params.orderId)
      .maybeSingle<{ id: string; status: string }>();
    if (orderResult.error) {
      return { ok: false, code: "error", message: "Something went wrong. Please try again." };
    }
    if (!orderResult.data || orderResult.data.status !== "awaiting_payment") {
      return { ok: false, code: "not_found", message: ORDER_CLOSED_MESSAGE };
    }

    // 1) Per-email resend limit (3 per 10 minutes, FR-4.6).
    const emailLimit = await hitDbRateLimit(admin, {
      bucket: `otp:email:${email}`,
      windowSeconds: OTP_EMAIL_WINDOW_SECONDS,
      limit: OTP_EMAIL_LIMIT,
    });
    if (!emailLimit.allowed) {
      return { ok: false, code: "rate_limited", message: RATE_LIMITED_MESSAGE };
    }

    // 2) Per-IP limit (10 per 10 minutes).
    const ipLimit = await hitDbRateLimit(admin, {
      bucket: `otp:ip:${params.ip}`,
      windowSeconds: OTP_IP_WINDOW_SECONDS,
      limit: OTP_IP_LIMIT,
    });
    if (!ipLimit.allowed) {
      return { ok: false, code: "rate_limited", message: RATE_LIMITED_MESSAGE };
    }

    // 3) Global daily cap across all recipients.
    const globalLimit = await hitDbRateLimit(admin, {
      bucket: "otp:global:day",
      windowSeconds: OTP_GLOBAL_WINDOW_SECONDS,
      limit: globalCap,
    });
    if (!globalLimit.allowed) {
      return { ok: false, code: "global_cap", message: GLOBAL_CAP_MESSAGE };
    }

    const code = generateOtpCode();
    const codeHash = hashOtpCode({
      code,
      orderId: params.orderId,
      email,
      secret: params.secret,
    });
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();

    const upsert = await admin.from("otp_codes").upsert(
      {
        email,
        order_id: params.orderId,
        code_hash: codeHash,
        attempts: 0,
        expires_at: expiresAt,
        created_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "order_id" },
    );
    if (upsert.error) {
      return { ok: false, code: "error", message: "Something went wrong. Please try again." };
    }

    // E0 hook (Resend, M4). A send failure is surfaced so the customer can retry.
    const delivery = await sendEmail({
      kind: "E0",
      to: email,
      code,
      expiresMinutes: OTP_TTL_MINUTES,
      orderId: params.orderId,
    });
    if (!delivery.ok) {
      return {
        ok: false,
        code: "error",
        message: "We could not send the verification code. Please try again.",
      };
    }

    return { ok: true, expiresAt };
  } catch {
    return { ok: false, code: "error", message: "Something went wrong. Please try again." };
  }
}

export type VerifyOtpResult =
  | { ok: true }
  | {
      ok: false;
      code: "invalid" | "expired" | "too_many_attempts" | "error";
      message: string;
    };

export const OTP_INVALID_MESSAGE = "Invalid or expired verification code. Please try again.";
const OTP_TOO_MANY_MESSAGE =
  "Too many incorrect attempts. Please request a new verification code.";

/**
 * Verifies an OTP code: atomic attempt increment, expiry check, constant-time
 * HMAC comparison, then single-use deletion.
 */
export async function verifyOtpCore(
  admin: SupabaseClient,
  params: {
    orderId: string;
    email: string;
    code: string;
    secret: string;
    now?: Date;
  },
): Promise<VerifyOtpResult> {
  const email = normalizeOtpEmail(params.email);
  const code = params.code.trim();
  const now = params.now ?? new Date();

  if (!/^\d{6}$/.test(code)) {
    return { ok: false, code: "invalid", message: OTP_INVALID_MESSAGE };
  }

  try {
    const claim = await admin.rpc("otp_claim_attempt", {
      p_order_id: params.orderId,
      p_email: email,
    });
    if (claim.error) {
      return { ok: false, code: "error", message: "Something went wrong. Please try again." };
    }
    const rows = (Array.isArray(claim.data) ? claim.data : claim.data ? [claim.data] : []) as Array<{
      attempts: number;
      code_hash: string;
      expires_at: string;
    }>;

    if (rows.length === 0) {
      // Either no active row for this (order, email), or the 5-attempt cap was
      // already reached. Distinguish for a clearer message.
      const existing = await admin
        .from("otp_codes")
        .select("attempts")
        .eq("order_id", params.orderId)
        .eq("email", email)
        .maybeSingle<{ attempts: number }>();
      if (existing.data && existing.data.attempts >= OTP_MAX_ATTEMPTS) {
        return { ok: false, code: "too_many_attempts", message: OTP_TOO_MANY_MESSAGE };
      }
      return { ok: false, code: "invalid", message: OTP_INVALID_MESSAGE };
    }

    const row = rows[0];
    const expiresAt = Date.parse(row.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) {
      return { ok: false, code: "expired", message: OTP_INVALID_MESSAGE };
    }

    const matches = otpCodeMatches({
      code,
      orderId: params.orderId,
      email,
      expectedHash: row.code_hash,
      secret: params.secret,
    });
    if (!matches) {
      return { ok: false, code: "invalid", message: OTP_INVALID_MESSAGE };
    }

    // Single use: delete with RETURNING id; zero rows means a concurrent request
    // already consumed this code.
    const consumed = await admin
      .from("otp_codes")
      .delete()
      .eq("order_id", params.orderId)
      .eq("email", email)
      .eq("code_hash", row.code_hash)
      .select("id");
    if (consumed.error) {
      return { ok: false, code: "error", message: "Something went wrong. Please try again." };
    }
    if (!consumed.data || consumed.data.length === 0) {
      return { ok: false, code: "invalid", message: OTP_INVALID_MESSAGE };
    }

    return { ok: true };
  } catch {
    return { ok: false, code: "error", message: "Something went wrong. Please try again." };
  }
}
