import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  approveOrderCore,
  canResendDelivery,
  isOrderId,
  normalizeAdminNotes,
  normalizeRejectReason,
  rejectOrderCore,
  resendDeliveryEmailCore,
} from "@/lib/admin/review";
import type { EmailPayload, EmailSender } from "@/lib/email/hooks";

/* eslint-disable @typescript-eslint/no-explicit-any -- fluent Supabase query stub, same approach as tests/integration/checkout.ts */

const ORDER_ID = "11111111-2222-4333-8444-555555555555";
const NOW = new Date("2026-12-19T12:00:00.000Z");
const SITE = "https://digiaura.digital";

type Row = Record<string, any>;

/**
 * In-memory Supabase stub: `from().select().eq().maybeSingle()` reads and
 * `from().update().eq()[.eq()].select()[.maybeSingle()]` applies the write
 * through the same filter chain — enough for the conditional updates (S5),
 * the conflict re-read, token minting and delivery bookkeeping.
 */
function fakeClient(store: { orders: Row[] }) {
  const updates: Array<{ payload: Row; filters: Array<[string, any]> }> = [];

  const matches = (row: Row, filters: Array<[string, any]>) =>
    filters.every(([key, value]) => row[key] === value);

  function selectQuery(filters: Array<[string, any]> = []): any {
    const query: any = {
      eq(key: string, value: any) {
        return selectQuery([...filters, [key, value]]);
      },
      order() {
        return query;
      },
      limit() {
        return query;
      },
      maybeSingle() {
        const hit = store.orders.find((row) => matches(row, filters));
        return Promise.resolve({ data: hit ? { ...hit } : null, error: null });
      },
      then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
        const rows = store.orders
          .filter((row) => matches(row, filters))
          .map((row) => ({ ...row }));
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return query;
  }

  function updateQuery(payload: Row, filters: Array<[string, any]> = []): any {
    const apply = (): Row[] => {
      const hits = store.orders.filter((row) => matches(row, filters));
      hits.forEach((row) => Object.assign(row, payload));
      updates.push({ payload, filters });
      return hits;
    };
    const query: any = {
      eq(key: string, value: any) {
        return updateQuery(payload, [...filters, [key, value]]);
      },
      select() {
        return {
          maybeSingle() {
            const hits = apply();
            return Promise.resolve({
              data: hits[0] ? { ...hits[0] } : null,
              error: null,
            });
          },
          then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
            const hits = apply();
            return Promise.resolve({
              data: hits.map((row) => ({ ...row })),
              error: null,
            }).then(resolve, reject);
          },
        };
      },
      then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
        apply();
        return Promise.resolve({ data: null, error: null }).then(resolve, reject);
      },
    };
    return query;
  }

  return {
    updates,
    client: {
      from() {
        return {
          select: () => selectQuery(),
          update: (payload: Row) => updateQuery(payload),
        };
      },
    } as unknown as SupabaseClient,
  };
}

function pendingOrder(overrides: Row = {}): Row {
  return {
    id: ORDER_ID,
    order_no: "DGA-2026-00042",
    status: "pending",
    product_title: "Creator Bundle",
    email: "buyer@example.com",
    delivery_email_attempts: 0,
    delivery_email_error: null,
    ...overrides,
  };
}

function recordingSender(result: { ok: boolean; error?: string } = { ok: true }) {
  const sent: EmailPayload[] = [];
  const sendEmail: EmailSender = async (payload) => {
    sent.push(payload);
    return result;
  };
  return { sent, sendEmail };
}

describe("pure review helpers (T6.5/T6.6)", () => {
  it("requires a bounded rejection reason", () => {
    expect(normalizeRejectReason("  ")).toEqual({
      ok: false,
      message: expect.stringContaining("reason"),
    });
    expect(normalizeRejectReason("no")).toEqual({ ok: false, message: expect.any(String) });
    expect(normalizeRejectReason(42)).toEqual({ ok: false, message: expect.any(String) });
    expect(normalizeRejectReason("  Does not match   our statement. ")).toEqual({
      ok: true,
      reason: "Does not match our statement.",
    });
    expect(normalizeRejectReason("x".repeat(501)).ok).toBe(false);
    expect(normalizeRejectReason("x".repeat(500)).ok).toBe(true);
  });

  it("offers resend only on approved orders", () => {
    expect(canResendDelivery("approved")).toBe(true);
    expect(canResendDelivery("pending")).toBe(false);
    expect(canResendDelivery("rejected")).toBe(false);
    expect(canResendDelivery("awaiting_payment")).toBe(false);
  });

  it("normalizes admin notes (trim, bound, empty clears)", () => {
    expect(normalizeAdminNotes(null)).toEqual({ ok: true, notes: null });
    expect(normalizeAdminNotes("")).toEqual({ ok: true, notes: null });
    expect(normalizeAdminNotes("   ")).toEqual({ ok: true, notes: null });
    expect(normalizeAdminNotes("  checked the statement  ")).toEqual({
      ok: true,
      notes: "checked the statement",
    });
    expect(normalizeAdminNotes("x".repeat(2001)).ok).toBe(false);
    expect(normalizeAdminNotes(7).ok).toBe(false);
  });

  it("validates order ids", () => {
    expect(isOrderId(ORDER_ID)).toBe(true);
    expect(isOrderId("not-a-uuid")).toBe(false);
    expect(isOrderId(undefined)).toBe(false);
  });
});

describe("approveOrderCore (FR-6.4, S5)", () => {
  it("flips pending → approved, records the review and sends E3 with a fresh link", async () => {
    const store = { orders: [pendingOrder()] };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await approveOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      now: NOW,
      sendEmail,
      siteUrl: SITE,
    });

    expect(result).toEqual({ ok: true, status: "approved", emailSent: true });
    expect(store.orders[0].status).toBe("approved");
    expect(store.orders[0].reviewed_by).toBe("admin@example.com");
    expect(store.orders[0].reviewed_at).toBe(NOW.toISOString());
    expect(store.orders[0].delivery_email_sent_at).toBe(NOW.toISOString());
    expect(store.orders[0].delivery_email_error).toBeNull();
    expect(store.orders[0].delivery_email_attempts).toBe(1);

    expect(sent).toHaveLength(1);
    const email = sent[0];
    expect(email.kind).toBe("E3");
    if (email.kind === "E3") {
      expect(email.to).toBe("buyer@example.com");
      expect(email.downloadUrl).toContain(`/api/download/${ORDER_ID}?token=`);
      expect(email.downloadUrl?.startsWith(SITE)).toBe(true);
    }
    // Only the hash is persisted — the raw token lives in the email only.
    expect(String(store.orders[0].download_token_hash)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reports a conflict (already reviewed) and never sends a second email", async () => {
    const store = { orders: [pendingOrder({ status: "approved" })] };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await approveOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      now: NOW,
      sendEmail,
      siteUrl: SITE,
    });

    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(sent).toHaveLength(0);
  });

  it("returns not_found for an unknown order", async () => {
    const store = { orders: [] as Row[] };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await approveOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      now: NOW,
      sendEmail,
    });

    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(sent).toHaveLength(0);
  });

  it("keeps the approval when the email fails and flags it for the hourly retry", async () => {
    const store = { orders: [pendingOrder()] };
    const { client } = fakeClient(store);
    const { sendEmail } = recordingSender({ ok: false, error: "resend 500" });

    const result = await approveOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      now: NOW,
      sendEmail,
      siteUrl: SITE,
    });

    expect(result).toEqual({
      ok: true,
      status: "approved",
      emailSent: false,
      emailError: "resend 500",
    });
    expect(store.orders[0].status).toBe("approved");
    expect(store.orders[0].delivery_email_sent_at).toBeUndefined();
    expect(store.orders[0].delivery_email_error).toBe("resend 500");
    expect(store.orders[0].delivery_email_attempts).toBe(1);
  });
});

describe("rejectOrderCore (FR-6.4)", () => {
  it("rejects an invalid reason before touching the database", async () => {
    const store = { orders: [pendingOrder()] };
    const { client, updates } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await rejectOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      reason: "  ",
      now: NOW,
      sendEmail,
    });

    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(updates).toHaveLength(0);
    expect(store.orders[0].status).toBe("pending");
    expect(sent).toHaveLength(0);
  });

  it("flips pending → rejected with the reason and sends E4", async () => {
    const store = { orders: [pendingOrder()] };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await rejectOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      reason: "  Does not match   our statement. ",
      now: NOW,
      sendEmail,
    });

    expect(result).toEqual({ ok: true, status: "rejected", emailSent: true });
    expect(store.orders[0].status).toBe("rejected");
    expect(store.orders[0].rejection_reason).toBe("Does not match our statement.");
    expect(store.orders[0].reviewed_by).toBe("admin@example.com");
    expect(store.orders[0].delivery_email_sent_at).toBe(NOW.toISOString());

    expect(sent).toHaveLength(1);
    const email = sent[0];
    expect(email.kind).toBe("E4");
    if (email.kind === "E4") {
      expect(email.rejectionReason).toBe("Does not match our statement.");
    }
  });

  it("reports a conflict when the order was already reviewed", async () => {
    const store = { orders: [pendingOrder({ status: "rejected" })] };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await rejectOrderCore({
      admin: client,
      orderId: ORDER_ID,
      reviewedBy: "admin@example.com",
      reason: "Duplicate transfer",
      now: NOW,
      sendEmail,
    });

    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(sent).toHaveLength(0);
  });
});

describe("resendDeliveryEmailCore (FR-6.4 resend button)", () => {
  it("re-sends E3 with a fresh token and restarts the retry budget", async () => {
    const store = {
      orders: [pendingOrder({ status: "approved", delivery_email_attempts: 3, delivery_email_error: "old failure" })],
    };
    const { client } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await resendDeliveryEmailCore({
      admin: client,
      orderId: ORDER_ID,
      now: NOW,
      sendEmail,
      siteUrl: SITE,
    });

    expect(result).toEqual({ ok: true, status: "approved", emailSent: true });
    expect(sent).toHaveLength(1);
    const email = sent[0];
    expect(email.kind).toBe("E3");
    if (email.kind === "E3") {
      expect(email.downloadUrl).toContain(`/api/download/${ORDER_ID}?token=`);
    }
    expect(store.orders[0].delivery_email_attempts).toBe(1);
    expect(store.orders[0].delivery_email_sent_at).toBe(NOW.toISOString());
    expect(store.orders[0].delivery_email_error).toBeNull();
  });

  it("refuses to resend for non-approved orders", async () => {
    const store = { orders: [pendingOrder()] };
    const { client, updates } = fakeClient(store);
    const { sent, sendEmail } = recordingSender();

    const result = await resendDeliveryEmailCore({
      admin: client,
      orderId: ORDER_ID,
      now: NOW,
      sendEmail,
    });

    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(sent).toHaveLength(0);
    // The refused resend performs no writes (only reads).
    expect(updates).toHaveLength(0);
  });

  it("returns not_found for an unknown order", async () => {
    const store = { orders: [] as Row[] };
    const { client } = fakeClient(store);
    const { sendEmail } = recordingSender();

    const result = await resendDeliveryEmailCore({
      admin: client,
      orderId: ORDER_ID,
      now: NOW,
      sendEmail,
    });

    expect(result).toMatchObject({ ok: false, code: "not_found" });
  });
});
