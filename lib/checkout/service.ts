import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAllowlistedAdminEmail, parseAdminEmails } from "@/lib/checkout/admin-email";
import {
  extFromProofPath,
  isProofExt,
  MAX_PROOF_BYTES,
  proofObjectPath,
  sanitizeProofImage,
} from "@/lib/checkout/image";
import {
  CHECKOUT_COOKIE_MAX_AGE_SECONDS,
  signCheckoutSession,
  verifyCheckoutSession,
  type CheckoutSession,
} from "@/lib/checkout/session";
import type { EmailSender } from "@/lib/email/hooks";
import { createResendSender } from "@/lib/email/resend";
import { normalizeOtpEmail, requestOtpCore, verifyOtpCore } from "@/lib/otp";
import { hitDbRateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  ADMIN_EMAIL_BLOCK_MESSAGE,
  checkoutContactSchema,
  checkoutSubmitSchema,
  flattenFieldErrors,
} from "@/lib/validation/checkout";

/**
 * Checkout core logic (M3: T3.2, T3.5, T3.9, T3.10). Pure server functions
 * accepting a service-role Supabase client so the server actions in
 * `actions/checkout.ts` stay thin and tsx integration tests can exercise the
 * real database + storage without a Next.js server.
 */

export const PROOF_BUCKET = "payment-proofs";
export const ORDER_SESSION_TTL_MS = 48 * 60 * 60 * 1000;

/** DB-backed rate limits (FR-4.7 / FR-8.7): 10/min per IP, 5/min per cookie. */
export const CHECKOUT_START_IP_LIMIT = 10;
export const CHECKOUT_START_SID_LIMIT = 5;
export const CHECKOUT_SUBMIT_IP_LIMIT = 10;
const RATE_WINDOW_SECONDS = 60;

export const CHECKOUT_MESSAGES = {
  notFound: "This product is not available.",
  rateLimited: "Too many requests. Please wait a moment and try again.",
  expired: "Your checkout session has expired. Please reload the page.",
  alreadySubmitted:
    "This order has already been submitted. Check your account or contact support if you need help.",
  captchaFailed: "Security check failed. Please complete the verification and try again.",
  invalidScreenshot:
    "The payment screenshot must be a valid JPG, PNG or WebP image under 5 MB.",
  screenshotMissing:
    "We could not find your uploaded screenshot. Please upload it again.",
  duplicateTransaction:
    "A payment with this transaction ID has already been submitted for this payment method. If you believe this is a mistake, please contact support.",
  paymentMethodInvalid: "Please select a valid payment method.",
  passwordRequired:
    "Your verification code was used. Set a password of at least 8 characters, request a new code, and submit again.",
  generic: "Something went wrong. Please try again.",
} as const;

type ProductRow = {
  id: string;
  title: string;
  price_usd: number | string;
};

type OrderRow = {
  id: string;
  order_no: string;
  user_id: string | null;
  product_id: string;
  product_title: string;
  amount_usd: number | string;
  status: string;
  screenshot_path: string | null;
  created_at: string;
};

export type StartOrderResult =
  | {
      ok: true;
      orderId: string;
      orderNo: string;
      productId: string;
      productTitle: string;
      amountUsd: number;
      reused: boolean;
      cookieValue: string;
      cookieMaxAge: number;
    }
  | {
      ok: false;
      code: "not_found" | "rate_limited" | "error";
      message: string;
    };

/**
 * startOrder core (FR-4.1, T3.2): called once after mount. Creates or reuses
 * the awaiting_payment order for this product, bound to the signed checkout
 * cookie (guest) or the logged-in user. Price comes from products_public,
 * never from the client.
 */
export async function startOrderCore(
  admin: SupabaseClient,
  params: {
    slug: string;
    sessionCookie: string | null;
    userId: string | null;
    ip: string;
    cookieSecret: string;
    now?: Date;
  },
): Promise<StartOrderResult> {
  const now = params.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);

  try {
    const productResult = await admin
      .from("products_public")
      .select("id, title, price_usd")
      .eq("slug", params.slug)
      .limit(1)
      .maybeSingle<ProductRow>();
    if (productResult.error) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }
    if (!productResult.data) {
      return { ok: false, code: "not_found", message: CHECKOUT_MESSAGES.notFound };
    }
    const product = productResult.data;
    const priceUsd = Number(product.price_usd);

    const existingSession = verifyCheckoutSession(
      params.sessionCookie,
      params.cookieSecret,
      nowSeconds,
    );
    const sid = existingSession?.sid ?? randomBytes(16).toString("hex");

    // Rate limits: per IP (10/min) and per browser session cookie (5/min).
    const ipLimit = await hitDbRateLimit(admin, {
      bucket: `checkout:start:ip:${params.ip}`,
      windowSeconds: RATE_WINDOW_SECONDS,
      limit: CHECKOUT_START_IP_LIMIT,
    });
    if (!ipLimit.allowed) {
      return { ok: false, code: "rate_limited", message: CHECKOUT_MESSAGES.rateLimited };
    }
    const sidLimit = await hitDbRateLimit(admin, {
      bucket: `checkout:start:sid:${sid}`,
      windowSeconds: RATE_WINDOW_SECONDS,
      limit: CHECKOUT_START_SID_LIMIT,
    });
    if (!sidLimit.allowed) {
      return { ok: false, code: "rate_limited", message: CHECKOUT_MESSAGES.rateLimited };
    }

    const cutoffIso = new Date(now.getTime() - ORDER_SESSION_TTL_MS).toISOString();
    let existingOrder: Pick<OrderRow, "id" | "order_no" | "amount_usd"> | null = null;

    // Reuse the cookie-bound awaiting order for this product when still fresh
    // (guest orders have user_id null; a logged-in user may also hold one).
    if (existingSession?.orderId && existingSession.productId === product.id) {
      const cookieOrder = await admin
        .from("orders")
        .select("id, order_no, amount_usd, user_id")
        .eq("id", existingSession.orderId)
        .eq("product_id", product.id)
        .eq("status", "awaiting_payment")
        .gte("created_at", cutoffIso)
        .maybeSingle<{ id: string; order_no: string; amount_usd: number | string; user_id: string | null }>();
      if (
        cookieOrder.data &&
        (cookieOrder.data.user_id === null || cookieOrder.data.user_id === params.userId)
      ) {
        existingOrder = cookieOrder.data;
      }
    }

    // Logged-in customers always reuse their own awaiting order for the product.
    if (!existingOrder && params.userId) {
      const userOrder = await admin
        .from("orders")
        .select("id, order_no, amount_usd")
        .eq("user_id", params.userId)
        .eq("product_id", product.id)
        .eq("status", "awaiting_payment")
        .gte("created_at", cutoffIso)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ id: string; order_no: string; amount_usd: number | string }>();
      if (userOrder.data) existingOrder = userOrder.data;
    }

    let orderId: string;
    let orderNo: string;
    let amountUsd: number;
    let reused: boolean;

    if (existingOrder) {
      orderId = existingOrder.id;
      orderNo = existingOrder.order_no;
      amountUsd = Number(existingOrder.amount_usd);
      reused = true;
    } else {
      const insert = await admin
        .from("orders")
        .insert({
          product_id: product.id,
          product_title: product.title,
          amount_usd: priceUsd,
          user_id: params.userId ?? null,
        })
        .select("id, order_no, amount_usd")
        .single<{ id: string; order_no: string; amount_usd: number | string }>();
      if (insert.error || !insert.data) {
        return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
      }
      orderId = insert.data.id;
      orderNo = insert.data.order_no;
      amountUsd = Number(insert.data.amount_usd);
      reused = false;
    }

    const cookieValue = signCheckoutSession(
      {
        sid,
        productId: product.id,
        orderId,
        exp: nowSeconds + CHECKOUT_COOKIE_MAX_AGE_SECONDS,
      },
      params.cookieSecret,
      nowSeconds,
    );

    return {
      ok: true,
      orderId,
      orderNo,
      productId: product.id,
      productTitle: product.title,
      amountUsd,
      reused,
      cookieValue,
      cookieMaxAge: CHECKOUT_COOKIE_MAX_AGE_SECONDS,
    };
  } catch {
    return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
  }
}

export type BoundOrder = {
  id: string;
  order_no: string;
  user_id: string | null;
  product_id: string;
  product_title: string;
  amount_usd: number;
  status: string;
  screenshot_path: string | null;
  created_at: string;
};

/**
 * Loads an order only if it is bound to the caller: logged-in orders require
 * the same user; guest orders (user_id null) require the signed cookie's
 * orderId and product.
 */
export async function loadBoundOrder(
  admin: SupabaseClient,
  params: {
    orderId: string;
    session: CheckoutSession | null;
    userId: string | null;
  },
): Promise<BoundOrder | null> {
  const { session, userId, orderId } = params;
  if (!session) return null;

  const result = await admin
    .from("orders")
    .select(
      "id, order_no, user_id, product_id, product_title, amount_usd, status, screenshot_path, created_at",
    )
    .eq("id", orderId)
    .maybeSingle<OrderRow>();
  if (result.error || !result.data) return null;
  const row = result.data;

  if (row.user_id !== null) {
    if (!userId || row.user_id !== userId) return null;
  } else if (session.orderId !== orderId || session.productId !== row.product_id) {
    return null;
  }

  return { ...row, amount_usd: Number(row.amount_usd) };
}

export type MintUploadResult =
  | { ok: true; path: string; token: string; signedUrl: string; ext: string }
  | {
      ok: false;
      code: "invalid_input" | "expired" | "already_submitted" | "error";
      message: string;
    };

/**
 * Mints a service-role signed upload URL for `payment-proofs/{order_id}/proof.{ext}`
 * (FR-4.8, T3.5). The path is bound to the order id; the browser uploads the
 * bytes directly to Supabase Storage.
 */
export async function mintProofUploadUrlCore(
  admin: SupabaseClient,
  params: {
    orderId: string;
    ext: string;
    sessionCookie: string | null;
    userId: string | null;
    cookieSecret: string;
    now?: Date;
  },
): Promise<MintUploadResult> {
  const now = params.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);

  if (!isProofExt(params.ext)) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Unsupported image type. Upload a JPG, PNG or WebP file.",
    };
  }

  try {
    const session = verifyCheckoutSession(params.sessionCookie, params.cookieSecret, nowSeconds);
    if (!session) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }
    const order = await loadBoundOrder(admin, {
      orderId: params.orderId,
      session,
      userId: params.userId,
    });
    if (!order) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }
    if (order.status !== "awaiting_payment") {
      return { ok: false, code: "already_submitted", message: CHECKOUT_MESSAGES.alreadySubmitted };
    }

    const path = proofObjectPath(order.id, params.ext);
    const minted = await admin.storage
      .from(PROOF_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (minted.error || !minted.data?.token) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }

    return {
      ok: true,
      path,
      token: minted.data.token,
      signedUrl: minted.data.signedUrl,
      ext: params.ext,
    };
  } catch {
    return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
  }
}

export type SubmitSessionPlan =
  | { type: "unchanged"; userId: string }
  | { type: "existing"; userId: string; email: string }
  | { type: "new"; userId: string; email: string; password: string };

export type SubmitErrorCode =
  | "validation"
  | "admin_email_blocked"
  | "rate_limited"
  | "captcha_failed"
  | "otp_failed"
  | "password_required"
  | "payment_method_invalid"
  | "screenshot_invalid"
  | "screenshot_missing"
  | "invalid_screenshot"
  | "duplicate_transaction"
  | "already_submitted"
  | "expired"
  | "error";

export type SubmitCheckoutResult =
  | {
      ok: true;
      orderId: string;
      orderNo: string;
      productTitle: string;
      amountUsd: number;
      session: SubmitSessionPlan;
    }
  | {
      ok: false;
      code: SubmitErrorCode;
      message: string;
      fieldErrors?: Record<string, string>;
    };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Submit core (FR-4.4/4.5/4.8/4.9, T3.9 + T3.10):
 *  zod → session binding → admin-email block → IP rate limit → Turnstile →
 *  OTP verify → account resolve → payment method → screenshot sniff + sharp
 *  sanitize (delete on failure) → create account if new → conditional UPDATE
 *  (`status='awaiting_payment'`) with compensation → profile → post-commit
 *  E1/E2 sends (never fail the order).
 */
export async function submitCheckoutCore(
  params: {
    admin: SupabaseClient;
    rawInput: unknown;
    orderId: string;
    sessionCookie: string | null;
    userId: string | null;
    userEmail?: string | null;
    ip: string;
    cookieSecret: string;
    otpSecret: string;
    turnstileSecret: string;
    adminEmails: string;
    siteUrl: string;
    sendEmail?: EmailSender;
    fetchImpl?: typeof fetch;
    now?: Date;
  },
): Promise<SubmitCheckoutResult> {
  const { admin, orderId } = params;
  const now = params.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const sendEmail = params.sendEmail ?? createResendSender({ client: admin });
  const bucket = admin.storage.from(PROOF_BUCKET);

  const removeUploaded = async (path: string | null): Promise<void> => {
    if (!path) return;
    try {
      await bucket.remove([path]);
    } catch {
      // Best-effort compensation; orphan sweep also cleans up later.
    }
  };

  // 1) Server-side validation.
  const parsed = checkoutSubmitSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      message: "Please correct the highlighted fields and try again.",
      fieldErrors: flattenFieldErrors(parsed.error),
    };
  }
  const input = parsed.data;

  try {
    // 2) Signed checkout cookie + bound order.
    const session = verifyCheckoutSession(params.sessionCookie, params.cookieSecret, nowSeconds);
    if (!session) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }

    const orderResult = await admin
      .from("orders")
      .select(
        "id, order_no, user_id, product_id, product_title, amount_usd, status, screenshot_path, created_at",
      )
      .eq("id", orderId)
      .maybeSingle<OrderRow>();
    if (orderResult.error) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }
    const order = orderResult.data;
    if (!order) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }
    if (order.status !== "awaiting_payment") {
      return { ok: false, code: "already_submitted", message: CHECKOUT_MESSAGES.alreadySubmitted };
    }
    if (order.user_id !== null) {
      if (!params.userId || order.user_id !== params.userId) {
        return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
      }
    } else if (session.orderId !== orderId || session.productId !== order.product_id) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }

    // Logged-in customers always use their locked session email (FR-4.11).
    const email =
      params.userId && params.userEmail
        ? normalizeOtpEmail(params.userEmail)
        : input.email;

    // 3) Admin-email checkout block (FR-4.5): allowlist ∪ app_metadata.role='admin'.
    if (isAllowlistedAdminEmail(email, params.adminEmails)) {
      return {
        ok: false,
        code: "admin_email_blocked",
        message: ADMIN_EMAIL_BLOCK_MESSAGE,
      };
    }
    const blocked = await admin.rpc("admin_email_blocked", { p_email: email });
    if (blocked.error) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }
    if (blocked.data === true) {
      return {
        ok: false,
        code: "admin_email_blocked",
        message: ADMIN_EMAIL_BLOCK_MESSAGE,
      };
    }

    // 4) Per-IP submit rate limit (10/min).
    const ipLimit = await hitDbRateLimit(admin, {
      bucket: `checkout:submit:ip:${params.ip}`,
      windowSeconds: RATE_WINDOW_SECONDS,
      limit: CHECKOUT_SUBMIT_IP_LIMIT,
    });
    if (!ipLimit.allowed) {
      return { ok: false, code: "rate_limited", message: CHECKOUT_MESSAGES.rateLimited };
    }

    // 5) Turnstile (fail-closed).
    const captcha = await verifyTurnstile({
      token: input.turnstileToken,
      secretKey: params.turnstileSecret,
      remoteIp: params.ip,
      fetchImpl: params.fetchImpl,
    });
    if (!captcha.ok) {
      return { ok: false, code: "captcha_failed", message: CHECKOUT_MESSAGES.captchaFailed };
    }

    // 6) OTP (single-use, attempt-capped; consumes the code on success).
    const otp = await verifyOtpCore(admin, {
      orderId,
      email,
      code: input.otp,
      secret: params.otpSecret,
      now,
    });
    if (!otp.ok) {
      return { ok: false, code: "otp_failed", message: otp.message };
    }

    // 7) Account resolution — no enumeration: existing accounts are signed in
    //    silently from the verified OTP, new accounts need the password field.
    let accountMode: "unchanged" | "existing" | "new";
    let targetUserId: string;

    if (params.userId) {
      accountMode = "unchanged";
      targetUserId = params.userId;
    } else {
      const existing = await admin.rpc("auth_user_id_by_email", { p_email: email });
      if (existing.error) {
        return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
      }
      const existingId =
        typeof existing.data === "string" && existing.data.length > 0 ? existing.data : null;
      if (existingId) {
        accountMode = "existing";
        targetUserId = existingId;
      } else {
        if (input.password.length < 8) {
          return {
            ok: false,
            code: "password_required",
            message: CHECKOUT_MESSAGES.passwordRequired,
            fieldErrors: {
              password: "Password must be at least 8 characters to create your account.",
            },
          };
        }
        accountMode = "new";
        targetUserId = "";
      }
    }

    // 8) Active payment method (snapshot name server-side).
    const method = await admin
      .from("payment_methods")
      .select("id, name")
      .eq("id", input.paymentMethodId)
      .eq("active", true)
      .maybeSingle<{ id: string; name: string }>();
    if (method.error) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }
    if (!method.data) {
      return {
        ok: false,
        code: "payment_method_invalid",
        message: CHECKOUT_MESSAGES.paymentMethodInvalid,
        fieldErrors: { paymentMethodId: "Select a valid payment method." },
      };
    }

    // 9) Screenshot: path must match this order's prefix, size ≤ 5 MB,
    //    magic-byte sniff must match the extension, sharp strips metadata and
    //    overwrites the object. Any failure deletes the object and never links it.
    const ext = extFromProofPath(orderId, input.screenshotPath);
    if (!ext) {
      return {
        ok: false,
        code: "screenshot_invalid",
        message: "Invalid screenshot path. Please upload your screenshot again.",
      };
    }
    const path = proofObjectPath(orderId, ext);

    const download = await bucket.download(path);
    if (download.error || !download.data) {
      await removeUploaded(path);
      return { ok: false, code: "screenshot_missing", message: CHECKOUT_MESSAGES.screenshotMissing };
    }
    const rawBytes = new Uint8Array(await download.data.arrayBuffer());
    if (rawBytes.byteLength === 0 || rawBytes.byteLength > MAX_PROOF_BYTES) {
      await removeUploaded(path);
      return { ok: false, code: "invalid_screenshot", message: CHECKOUT_MESSAGES.invalidScreenshot };
    }
    const sanitized = await sanitizeProofImage(rawBytes, ext);
    if (!sanitized.ok) {
      await removeUploaded(path);
      return { ok: false, code: "invalid_screenshot", message: CHECKOUT_MESSAGES.invalidScreenshot };
    }
    const overwrite = await bucket.upload(path, sanitized.data, {
      contentType: sanitized.contentType,
      upsert: true,
      cacheControl: "0",
    });
    if (overwrite.error) {
      await removeUploaded(path);
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }

    // 10) Create the account for a new email (after validation so early
    //     failures never leave orphan users). Existing accounts need no write.
    let createdNewUser = false;
    if (accountMode === "new") {
      const created = await admin.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.fullName },
      });
      if (created.error || !created.data.user) {
        // Race: the account may have been created by a concurrent request.
        const raced = await admin.rpc("auth_user_id_by_email", { p_email: email });
        const racedId = typeof raced.data === "string" && raced.data.length > 0 ? raced.data : null;
        if (racedId && !raced.error) {
          accountMode = "existing";
          targetUserId = racedId;
        } else {
          await removeUploaded(path);
          return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
        }
      } else {
        createdNewUser = true;
        targetUserId = created.data.user.id;
      }
    }

    const rollbackNewUser = async (): Promise<void> => {
      if (!createdNewUser || !targetUserId) return;
      try {
        await admin.auth.admin.deleteUser(targetUserId);
      } catch {
        // Best effort — admin can clean up an orphan auth user if needed.
      }
    };

    // 11) Conditional UPDATE: the order id is the idempotency token (FR-4.4).
    const updateResult = await admin
      .from("orders")
      .update({
        status: "pending",
        user_id: targetUserId,
        payment_method_id: method.data.id,
        payment_method_name: method.data.name,
        transaction_id: input.transactionId,
        screenshot_path: path,
        full_name: input.fullName,
        email,
        phone: input.phone,
        updated_at: now.toISOString(),
      })
      .eq("id", orderId)
      .eq("status", "awaiting_payment")
      .or(`user_id.is.null,user_id.eq.${targetUserId}`)
      .select("id, order_no, product_title, amount_usd, status")
      .maybeSingle<{
        id: string;
        order_no: string;
        product_title: string;
        amount_usd: number | string;
        status: string;
      }>();

    if (updateResult.error) {
      await removeUploaded(path);
      await rollbackNewUser();
      if (updateResult.error.code === "23505") {
        return {
          ok: false,
          code: "duplicate_transaction",
          message: CHECKOUT_MESSAGES.duplicateTransaction,
          fieldErrors: {
            transactionId:
              "This transaction ID has already been submitted for this payment method.",
          },
        };
      }
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }

    const updated = updateResult.data;
    if (!updated) {
      // Zero rows: another request already submitted the order or cron purged it.
      // Keep the object at the deterministic path (it belongs to the winning
      // submission); the orphan sweep cleans it up if the order is gone.
      await rollbackNewUser();
      return { ok: false, code: "already_submitted", message: CHECKOUT_MESSAGES.alreadySubmitted };
    }

    // 12) Profile display fields (best effort — trigger already created the row).
    const profileUpdate = await admin
      .from("profiles")
      .update({ full_name: input.fullName, phone: input.phone })
      .eq("id", targetUserId);
    if (profileUpdate.error) {
      console.error(`[checkout] profile update failed for user ${targetUserId}`);
    }

    const orderNo = updated.order_no;
    const productTitle = updated.product_title;
    const amountUsd = Number(updated.amount_usd);

    // 13) Post-commit email hooks E1 + E2 (Resend, M4). Failures are logged
    //     to the order row and never fail the order (FR-4.9).
    let hookError: string | null = null;
    try {
      const e1 = await sendEmail({
        kind: "E1",
        to: email,
        orderId,
        orderNo,
        productTitle,
        amountUsd,
      });
      if (!e1.ok) hookError = `E1: ${e1.error ?? "failed"}`;
    } catch (error) {
      hookError = `E1: ${errorMessage(error)}`;
    }
    const adminRecipients = parseAdminEmails(params.adminEmails);
    if (adminRecipients.length > 0) {
      try {
        const e2 = await sendEmail({
          kind: "E2",
          to: adminRecipients,
          orderId,
          orderNo,
          productTitle,
          amountUsd,
          customerName: input.fullName,
          customerEmail: email,
          adminUrl: `${params.siteUrl.replace(/\/+$/, "")}/admin/orders/${orderId}`,
        });
        if (!e2.ok) {
          hookError = [hookError, `E2: ${e2.error ?? "failed"}`].filter(Boolean).join("; ");
        }
      } catch (error) {
        hookError = [hookError, `E2: ${errorMessage(error)}`].filter(Boolean).join("; ");
      }
    }
    if (hookError) {
      console.error(`[checkout] post-commit email hook failed for order ${orderId}: ${hookError}`);
      await admin
        .from("orders")
        .update({ delivery_email_error: hookError.slice(0, 500) })
        .eq("id", orderId);
    }

    const sessionPlan: SubmitSessionPlan =
      accountMode === "unchanged"
        ? { type: "unchanged", userId: targetUserId }
        : accountMode === "existing"
          ? { type: "existing", userId: targetUserId, email }
          : { type: "new", userId: targetUserId, email, password: input.password };

    return {
      ok: true,
      orderId,
      orderNo,
      productTitle,
      amountUsd,
      session: sessionPlan,
    };
  } catch {
    return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
  }
}

export type RequestCheckoutOtpResult =
  | { ok: true; expiresAt: string }
  | {
      ok: false;
      code:
        | "validation"
        | "expired"
        | "already_submitted"
        | "admin_email_blocked"
        | "rate_limited"
        | "global_cap"
        | "error";
      message: string;
      fieldErrors?: Record<string, string>;
    };

/**
 * Request OTP core (T3.6): validates the contact fields, checks the signed
 * cookie binding, blocks admin emails, then delegates to requestOtpCore
 * (DB-backed limits + E0 hook).
 */
export async function requestCheckoutOtpCore(
  admin: SupabaseClient,
  params: {
    rawInput: unknown;
    orderId: string;
    sessionCookie: string | null;
    userId: string | null;
    userEmail?: string | null;
    ip: string;
    cookieSecret: string;
    otpSecret: string;
    adminEmails: string;
    sendEmail?: EmailSender;
    globalCap?: number;
    now?: Date;
  },
): Promise<RequestCheckoutOtpResult> {
  const now = params.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);

  // Validate basic contact fields (fullName, email, phone) before sending.
  const parsed = checkoutContactSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      message: "Please check your name, email and phone number.",
      fieldErrors: flattenFieldErrors(parsed.error),
    };
  }

  try {
    const session = verifyCheckoutSession(params.sessionCookie, params.cookieSecret, nowSeconds);
    if (!session) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }
    const order = await loadBoundOrder(admin, {
      orderId: params.orderId,
      session,
      userId: params.userId,
    });
    if (!order) {
      return { ok: false, code: "expired", message: CHECKOUT_MESSAGES.expired };
    }
    if (order.status !== "awaiting_payment") {
      return { ok: false, code: "already_submitted", message: CHECKOUT_MESSAGES.alreadySubmitted };
    }

    const email =
      params.userId && params.userEmail
        ? normalizeOtpEmail(params.userEmail)
        : parsed.data.email;

    if (isAllowlistedAdminEmail(email, params.adminEmails)) {
      return { ok: false, code: "admin_email_blocked", message: ADMIN_EMAIL_BLOCK_MESSAGE };
    }
    const blocked = await admin.rpc("admin_email_blocked", { p_email: email });
    if (blocked.error) {
      return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
    }
    if (blocked.data === true) {
      return { ok: false, code: "admin_email_blocked", message: ADMIN_EMAIL_BLOCK_MESSAGE };
    }

    const result = await requestOtpCore(admin, {
      orderId: params.orderId,
      email,
      ip: params.ip,
      secret: params.otpSecret,
      globalCap: params.globalCap,
      sendEmail: params.sendEmail,
      now,
    });
    if (result.ok) return { ok: true, expiresAt: result.expiresAt };
    if (result.code === "not_found") {
      return { ok: false, code: "expired", message: result.message };
    }
    return { ok: false, code: result.code, message: result.message };
  } catch {
    return { ok: false, code: "error", message: CHECKOUT_MESSAGES.generic };
  }
}
