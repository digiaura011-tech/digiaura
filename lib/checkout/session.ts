import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Checkout session cookie (FR-4.1): `<base64url(JSON payload)>.<hmac-sha256>`.
 * The signed value binds a guest browser to its pre-created awaiting_payment
 * order. No server-only imports so it is unit-testable and shared by the
 * server action and the integration tests.
 */

export const CHECKOUT_COOKIE_NAME = "dg_checkout";
export const CHECKOUT_COOKIE_MAX_AGE_SECONDS = 48 * 60 * 60;

export type CheckoutSession = {
  /** Random per-browser session id used for rate-limit bucketing. */
  sid: string;
  productId: string;
  orderId: string | null;
  /** Expiry as unix seconds (48 h after the order was opened). */
  exp: number;
};

export type CheckoutSessionPayload = Omit<CheckoutSession, "orderId" | "exp"> &
  Partial<Pick<CheckoutSession, "orderId" | "exp">>;

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Serializes and signs a checkout session for the cookie value. */
export function signCheckoutSession(
  session: CheckoutSessionPayload,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const full: CheckoutSession = {
    sid: session.sid,
    productId: session.productId,
    orderId: session.orderId ?? null,
    exp: session.exp ?? nowSeconds + CHECKOUT_COOKIE_MAX_AGE_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  return `${payload}.${signPayload(payload, secret)}`;
}

/**
 * Verifies the cookie signature and expiry. Returns null for any tampered,
 * malformed or expired value (constant-time signature comparison).
 */
export function verifyCheckoutSession(
  value: string | undefined | null,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): CheckoutSession | null {
  if (!value || typeof value !== "string") return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expected = Buffer.from(signPayload(payload, secret), "utf8");
  const actual = Buffer.from(signature, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const candidate = parsed as Record<string, unknown>;
  const sid = candidate.sid;
  const productId = candidate.productId;
  const orderId = candidate.orderId;
  const exp = candidate.exp;

  if (typeof sid !== "string" || sid.length < 8 || sid.length > 128) return null;
  if (typeof productId !== "string" || productId.length === 0 || productId.length > 128) {
    return null;
  }
  if (orderId !== null && (typeof orderId !== "string" || orderId.length === 0 || orderId.length > 128)) {
    return null;
  }
  if (typeof exp !== "number" || !Number.isInteger(exp)) return null;
  if (exp <= nowSeconds) return null;

  return { sid, productId, orderId: orderId ?? null, exp };
}
