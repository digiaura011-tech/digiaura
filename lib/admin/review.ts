/**
 * Pure admin-review helpers (FR-6.4, plan.md M6 T6.5/T6.6). No server-only
 * imports so the client forms, server actions and unit tests share one rule
 * set — the same pattern as lib/validation/auth.ts.
 */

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
export function normalizeAdminNotes(raw: unknown): { ok: true; notes: string | null } | { ok: false; message: string } {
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
