"use server";

import { revalidatePath } from "next/cache";
import { REVIEW_MESSAGES, isOrderId, normalizeAdminNotes } from "@/lib/admin/review";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin server actions (FR-6.4, plan.md M6 T6.5/T6.6). Thin wrappers:
 * `requireAdmin()` re-checks role + aal2 on **every** call (never rely on
 * proxy.ts or the layout alone), then the service-role client performs the
 * write. Cores in lib/admin/review.ts stay pure and unit-testable.
 *
 * Actions return `{ ok, message }`; the client components show the message
 * and call `router.refresh()` — no `redirect()` signals to swallow.
 */

export type AdminActionResult = { ok: true; message: string } | { ok: false; message: string };

type AdminContext =
  | { ok: true; admin: ReturnType<typeof createAdminClient>; email: string }
  | { ok: false; message: string };

async function adminContext(): Promise<AdminContext> {
  const guard = await requireAdmin();
  if (!guard.ok) {
    return {
      ok: false,
      message: guard.reason === "unauthenticated" ? REVIEW_MESSAGES.unauthenticated : REVIEW_MESSAGES.forbidden,
    };
  }
  return {
    ok: true,
    admin: createAdminClient(),
    email: guard.user.email ?? guard.user.id,
  };
}

/** T6.5: save (or clear) the admin notes on an order. */
export async function saveAdminNotes(input: {
  orderId?: unknown;
  notes?: unknown;
}): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return { ok: false, message: ctx.message };

  const orderId = input?.orderId;
  if (!isOrderId(orderId)) return { ok: false, message: REVIEW_MESSAGES.notFound };

  const normalized = normalizeAdminNotes(input?.notes);
  if (!normalized.ok) return { ok: false, message: normalized.message };

  const { error, data } = await ctx.admin
    .from("orders")
    .update({
      admin_notes: normalized.notes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error(`[admin] save notes failed for ${orderId}: ${error.message}`);
    return { ok: false, message: REVIEW_MESSAGES.generic };
  }
  if (!data) return { ok: false, message: REVIEW_MESSAGES.notFound };

  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: true, message: "Notes saved." };
}
