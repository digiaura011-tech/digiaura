/**
 * Admin review core (FR-6.4 / S5 / FR-6.6, plan.md M6 T6.5/T6.6).
 *
 * Pure module (no server-only imports): the server actions in
 * actions/admin/review.ts wrap these with `requireAdmin()`; unit tests
 * inject a fake Supabase client and a stub sender — the same pattern as
 * lib/download.ts / lib/checkout/service.ts.
 *
 * Race safety (S5 / AC-17f): every decision is a **conditional** UPDATE
 * `WHERE id = … AND status = 'pending'` with `.select()` — zero rows means
 * another admin already reviewed the order, and we never send a second email.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { issueDownloadToken } from "@/lib/download";
import type { DeliveryEmail, EmailSender } from "@/lib/email/hooks";
import { createResendSender } from "@/lib/email/resend";

/** Rejection reason limits: required (FR-6.4), bounded for the UI + E4. */
export const REJECT_REASON_MIN = 3;
export const REJECT_REASON_MAX = 500;

export const REVIEW_MESSAGES = {
  approved: "Order approved — the customer was emailed their download link.",
  approvedEmailFailed:
    "Order approved, but the email could not be sent. It will be retried automatically — or use Resend delivery email.",
  rejected: "Order rejected — the customer was emailed the reason.",
  rejectedEmailFailed:
    "Order rejected, but the email could not be sent. It will be retried automatically.",
  conflict: "This order was already reviewed — reload the page to see its current state.",
  notFound: "Order not found.",
  invalidReason: "Enter a reason for the rejection (at least 3 characters).",
  notesTooLong: "Notes are limited to 2000 characters.",
  generic: "Something went wrong. Please try again.",
  resendNotApproved: "Only approved orders can re-send the delivery email.",
  resendOk: "Delivery email sent with a fresh download link.",
  resendFailed: "The email could not be sent — it will be retried automatically.",
  unauthenticated: "Your session expired — sign in again.",
  forbidden: "Not authorized.",
} as const;

// ── Pure input rules ─────────────────────────────────────────────────────────

export type RejectReasonResult =
  | { ok: true; reason: string }
  | { ok: false; message: string };

/** Required, trimmed, bounded rejection reason (FR-6.4 Reject → reason modal). */
export function normalizeRejectReason(raw: unknown): RejectReasonResult {
  if (typeof raw !== "string") {
    return { ok: false, message: REVIEW_MESSAGES.invalidReason };
  }
  const reason = raw.trim().replace(/\s+/g, " ");
  if (reason.length < REJECT_REASON_MIN || reason.length > REJECT_REASON_MAX) {
    return { ok: false, message: REVIEW_MESSAGES.invalidReason };
  }
  return { ok: true, reason };
}

/**
 * FR-6.4: the "Resend delivery email" button exists on approved orders —
 * visible when `delivery_email_sent_at` is null or on demand.
 */
export function canResendDelivery(status: string): boolean {
  return status === "approved";
}

/** Admin notes: trimmed, bounded; empty clears the note (null). */
export function normalizeAdminNotes(
  raw: unknown,
): { ok: true; notes: string | null } | { ok: false; message: string } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, notes: null };
  if (typeof raw !== "string") return { ok: false, message: REVIEW_MESSAGES.generic };
  const notes = raw.trim();
  if (notes.length > 2000) return { ok: false, message: REVIEW_MESSAGES.notesTooLong };
  return { ok: true, notes: notes.length > 0 ? notes : null };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isOrderId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// ── Review cores (conditional updates, post-commit E3/E4) ────────────────────

export type ReviewOutcome =
  | { ok: true; status: "approved" | "rejected"; emailSent: boolean; emailError?: string }
  | { ok: false; code: "invalid" | "conflict" | "not_found" | "error"; message: string };

type ReviewDeps = {
  admin: SupabaseClient;
  orderId: string;
  reviewedBy: string;
  now?: Date;
  sendEmail?: EmailSender;
  siteUrl?: string;
};

type DecisionRow = {
  id: string;
  order_no: string;
  product_title: string;
  email: string | null;
  delivery_email_attempts: number | null;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Zero rows on the conditional update: already reviewed, or gone (S5). */
async function resolveConflict(
  admin: SupabaseClient,
  orderId: string,
): Promise<ReviewOutcome> {
  const existing = await admin
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .maybeSingle<{ id: string; status: string }>();
  if (existing.error) {
    console.error(`[admin] conflict lookup failed for ${orderId}: ${existing.error.message}`);
    return { ok: false, code: "error", message: REVIEW_MESSAGES.generic };
  }
  if (!existing.data) return { ok: false, code: "not_found", message: REVIEW_MESSAGES.notFound };
  return { ok: false, code: "conflict", message: REVIEW_MESSAGES.conflict };
}

/**
 * Post-commit delivery bookkeeping: `delivery_email_sent_at` on success,
 * `delivery_email_error` on failure — the hourly job (FR-4.3) retries
 * failures up to 3 attempts, exactly like checkout's E1/E2 hooks (FR-4.9).
 */
async function recordDelivery(
  admin: SupabaseClient,
  orderId: string,
  now: Date,
  attempts: number,
  outcome: { ok: boolean; error?: string },
): Promise<void> {
  const nowIso = now.toISOString();
  const payload = outcome.ok
    ? {
        delivery_email_sent_at: nowIso,
        delivery_email_error: null,
        delivery_email_attempts: attempts,
        updated_at: nowIso,
      }
    : {
        delivery_email_error: (outcome.error ?? "send failed").slice(0, 500),
        delivery_email_attempts: attempts,
        updated_at: nowIso,
      };
  const { error } = await admin.from("orders").update(payload).eq("id", orderId);
  if (error) {
    console.error(`[admin] delivery record failed for ${orderId}: ${error.message}`);
  }
}

/** Sends E3 with a fresh download token; falls back to `/account` without one. */
async function sendApprovedEmail(params: {
  admin: SupabaseClient;
  orderId: string;
  row: { order_no: string; product_title: string; email: string | null };
  now: Date;
  attempts: number;
  sendEmail?: EmailSender;
  siteUrl?: string;
}): Promise<{ emailSent: boolean; emailError?: string }> {
  const { admin, orderId, row, now, attempts } = params;

  // Fresh raw token for the link — only its hash is persisted (FR-9.1).
  let token: string | null = null;
  try {
    const issued = await issueDownloadToken({ admin, orderId, now });
    if (issued.ok) token = issued.token;
  } catch (error) {
    console.error(`[admin] token mint failed for ${orderId}: ${errorMessage(error)}`);
  }

  const base = (params.siteUrl ?? "").replace(/\/+$/, "");
  const payload: DeliveryEmail = {
    kind: "E3",
    to: row.email ?? "",
    orderId,
    orderNo: row.order_no,
    productTitle: row.product_title,
    ...(token && base
      ? { downloadUrl: `${base}/api/download/${orderId}?token=${encodeURIComponent(token)}` }
      : {}),
  };

  const send = params.sendEmail ?? createResendSender({ client: admin });
  let outcome: { ok: boolean; error?: string };
  try {
    outcome = await send(payload);
  } catch (error) {
    outcome = { ok: false, error: errorMessage(error) };
  }

  await recordDelivery(admin, orderId, now, attempts, outcome);
  return outcome.ok ? { emailSent: true } : { emailSent: false, emailError: outcome.error };
}

/**
 * Approve (FR-6.4): conditional `pending → approved` (S5), then E3 with the
 * download link. Zero rows ⇒ conflict — no second email is ever sent.
 */
export async function approveOrderCore(deps: ReviewDeps): Promise<ReviewOutcome> {
  const { admin, orderId, reviewedBy } = deps;
  if (!isOrderId(orderId)) {
    return { ok: false, code: "not_found", message: REVIEW_MESSAGES.notFound };
  }
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();

  const updated = await admin
    .from("orders")
    .update({
      status: "approved",
      reviewed_by: reviewedBy,
      reviewed_at: nowIso,
      delivery_email_error: null,
      updated_at: nowIso,
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id, order_no, product_title, email, delivery_email_attempts")
    .maybeSingle<DecisionRow>();

  if (updated.error) {
    console.error(`[admin] approve failed for ${orderId}: ${updated.error.message}`);
    return { ok: false, code: "error", message: REVIEW_MESSAGES.generic };
  }
  if (!updated.data) return resolveConflict(admin, orderId);

  const row = updated.data;
  const send = await sendApprovedEmail({
    admin,
    orderId,
    row,
    now,
    attempts: Number(row.delivery_email_attempts ?? 0) + 1,
    sendEmail: deps.sendEmail,
    siteUrl: deps.siteUrl,
  });

  return send.emailSent
    ? { ok: true, status: "approved", emailSent: true }
    : { ok: true, status: "approved", emailSent: false, emailError: send.emailError };
}

/**
 * Reject (FR-6.4): required reason, conditional `pending → rejected`, then E4.
 * Zero rows ⇒ conflict — no second email is ever sent.
 */
export async function rejectOrderCore(
  deps: ReviewDeps & { reason: unknown },
): Promise<ReviewOutcome> {
  const { admin, orderId, reviewedBy } = deps;
  if (!isOrderId(orderId)) {
    return { ok: false, code: "not_found", message: REVIEW_MESSAGES.notFound };
  }
  const normalized = normalizeRejectReason(deps.reason);
  if (!normalized.ok) {
    return { ok: false, code: "invalid", message: normalized.message };
  }
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();

  const updated = await admin
    .from("orders")
    .update({
      status: "rejected",
      rejection_reason: normalized.reason,
      reviewed_by: reviewedBy,
      reviewed_at: nowIso,
      delivery_email_error: null,
      updated_at: nowIso,
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id, order_no, product_title, email, delivery_email_attempts")
    .maybeSingle<DecisionRow>();

  if (updated.error) {
    console.error(`[admin] reject failed for ${orderId}: ${updated.error.message}`);
    return { ok: false, code: "error", message: REVIEW_MESSAGES.generic };
  }
  if (!updated.data) return resolveConflict(admin, orderId);

  const row = updated.data;
  const payload: DeliveryEmail = {
    kind: "E4",
    to: row.email ?? "",
    orderId,
    orderNo: row.order_no,
    productTitle: row.product_title,
    rejectionReason: normalized.reason,
  };
  const send = deps.sendEmail ?? createResendSender({ client: admin });
  let outcome: { ok: boolean; error?: string };
  try {
    outcome = await send(payload);
  } catch (error) {
    outcome = { ok: false, error: errorMessage(error) };
  }
  await recordDelivery(admin, orderId, now, Number(row.delivery_email_attempts ?? 0) + 1, outcome);

  return outcome.ok
    ? { ok: true, status: "rejected", emailSent: true }
    : { ok: true, status: "rejected", emailSent: false, emailError: outcome.error };
}

/**
 * "Resend delivery email" (FR-6.4): approved orders only — mints a fresh
 * token/link and restarts the retry budget (attempts = 1).
 */
export async function resendDeliveryEmailCore(deps: {
  admin: SupabaseClient;
  orderId: string;
  now?: Date;
  sendEmail?: EmailSender;
  siteUrl?: string;
}): Promise<ReviewOutcome> {
  const { admin, orderId } = deps;
  if (!isOrderId(orderId)) {
    return { ok: false, code: "not_found", message: REVIEW_MESSAGES.notFound };
  }
  const now = deps.now ?? new Date();

  const loaded = await admin
    .from("orders")
    .select("id, order_no, product_title, email, status")
    .eq("id", orderId)
    .maybeSingle<{ id: string; order_no: string; product_title: string; email: string | null; status: string }>();

  if (loaded.error) {
    console.error(`[admin] resend load failed for ${orderId}: ${loaded.error.message}`);
    return { ok: false, code: "error", message: REVIEW_MESSAGES.generic };
  }
  if (!loaded.data) return { ok: false, code: "not_found", message: REVIEW_MESSAGES.notFound };
  if (!canResendDelivery(loaded.data.status)) {
    return { ok: false, code: "invalid", message: REVIEW_MESSAGES.resendNotApproved };
  }

  const send = await sendApprovedEmail({
    admin,
    orderId,
    row: loaded.data,
    now,
    attempts: 1, // manual resend restarts the hourly retry budget
    sendEmail: deps.sendEmail,
    siteUrl: deps.siteUrl,
  });

  return send.emailSent
    ? { ok: true, status: "approved", emailSent: true }
    : { ok: true, status: "approved", emailSent: false, emailError: send.emailError };
}
