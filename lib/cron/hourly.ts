import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailSender } from "@/lib/email/hooks";
import { createResendSender } from "@/lib/email/resend";

/**
 * Hourly maintenance job core (T3.12, plan.md §3, specs.md FR-4.3 / Appendix A §6):
 *  (a) purge `awaiting_payment` orders older than 48 h together with their
 *      uploaded proof files,
 *  (b) sweep orphan uploads in `payment-proofs` (no order / stale file for a
 *      submitted order),
 *  (c) retry failed E3/E4 delivery emails up to 3 attempts, then leave the
 *      order flagged via `delivery_email_error`.
 *
 * Bounded batches, idempotent, no long-running work — well under the 120 s
 * Hostinger request timeout. Pure module (no server-only imports) so tsx
 * integration tests can exercise it directly.
 */

export const PURGE_AFTER_HOURS = 48;
export const PURGE_BATCH_SIZE = 100;
export const PURGE_MAX_BATCHES = 3;
export const ORPHAN_ROOT_LIMIT = 100;
export const ORPHAN_FILES_PER_ORDER = 20;
export const RETRY_BATCH_LIMIT = 20;
export const DELIVERY_MAX_ATTEMPTS = 3;
export const PROOF_BUCKET = "payment-proofs";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HourlyStats = {
  ok: boolean;
  purgedOrders: number;
  purgedFiles: number;
  orphansRemoved: number;
  retriesAttempted: number;
  retriesSucceeded: number;
  retryFlagged: number;
  durationMs: number;
  errors: string[];
};

export async function runHourlyMaintenance(deps: {
  admin: SupabaseClient;
  now?: Date;
  sendEmail?: EmailSender;
  siteUrl?: string;
}): Promise<HourlyStats> {
  const startedAt = Date.now();
  const { admin } = deps;
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();
  const sendEmail = deps.sendEmail ?? createResendSender({ client: deps.admin });
  const bucket = admin.storage.from(PROOF_BUCKET);
  const errors: string[] = [];
  let purgedOrders = 0;
  let purgedFiles = 0;
  let orphansRemoved = 0;
  let retriesAttempted = 0;
  let retriesSucceeded = 0;
  let retryFlagged = 0;

  // ── (a) Purge awaiting_payment orders older than 48 h + their files ────────
  try {
    const cutoffIso = new Date(
      now.getTime() - PURGE_AFTER_HOURS * 60 * 60 * 1000,
    ).toISOString();

    for (let batch = 0; batch < PURGE_MAX_BATCHES; batch += 1) {
      const stale = await admin
        .from("orders")
        .select("id, screenshot_path")
        .eq("status", "awaiting_payment")
        .lt("created_at", cutoffIso)
        .order("created_at", { ascending: true })
        .limit(PURGE_BATCH_SIZE);
      if (stale.error) {
        errors.push(`purge select: ${stale.error.message}`);
        break;
      }
      const rows = (stale.data ?? []) as Array<{ id: string; screenshot_path: string | null }>;
      if (rows.length === 0) break;

      for (const order of rows) {
        // Remove every uploaded object under the order's folder prefix.
        const paths = new Set<string>();
        const listed = await bucket.list(order.id, { limit: 100 });
        if (listed.error) {
          errors.push(`purge list ${order.id}: ${listed.error.message}`);
        } else {
          for (const entry of listed.data ?? []) {
            if (entry.name) paths.add(`${order.id}/${entry.name}`);
          }
        }
        if (order.screenshot_path) paths.add(order.screenshot_path);

        if (paths.size > 0) {
          const removed = await bucket.remove([...paths]);
          if (removed.error) {
            errors.push(`purge remove ${order.id}: ${removed.error.message}`);
          } else {
            purgedFiles += paths.size;
          }
        }

        const deleted = await admin
          .from("orders")
          .delete()
          .eq("id", order.id)
          .eq("status", "awaiting_payment")
          .select("id");
        if (deleted.error) {
          errors.push(`purge delete ${order.id}: ${deleted.error.message}`);
        } else if (deleted.data && deleted.data.length > 0) {
          purgedOrders += 1;
        }
      }

      if (rows.length < PURGE_BATCH_SIZE) break;
    }
  } catch (error) {
    errors.push(`purge: ${error instanceof Error ? error.message : String(error)}`);
  }

  // ── (b) Orphan-upload sweep ────────────────────────────────────────────────
  try {
    const root = await bucket.list("", { limit: ORPHAN_ROOT_LIMIT });
    if (root.error) {
      errors.push(`orphan list: ${root.error.message}`);
    } else {
      for (const entry of root.data ?? []) {
        if (!entry.name) continue;

        // Root-level file (not inside an order folder) — always an orphan.
        if (entry.id !== null) {
          const removed = await bucket.remove([entry.name]);
          if (removed.error) {
            errors.push(`orphan remove ${entry.name}: ${removed.error.message}`);
          } else {
            orphansRemoved += 1;
          }
          continue;
        }

        // Folder entry: expected to be named after an order id.
        const folder = entry.name;
        const children = await bucket.list(folder, { limit: ORPHAN_FILES_PER_ORDER });
        if (children.error) {
          errors.push(`orphan list ${folder}: ${children.error.message}`);
          continue;
        }
        const files = (children.data ?? []).filter((child) => child.name && child.id !== null);
        if (files.length === 0) continue;

        if (!UUID_PATTERN.test(folder)) {
          // Not an order folder at all — remove its files.
          const paths = files.map((file) => `${folder}/${file.name}`);
          const removed = await bucket.remove(paths);
          if (removed.error) {
            errors.push(`orphan remove ${folder}: ${removed.error.message}`);
          } else {
            orphansRemoved += paths.length;
          }
          continue;
        }

        const orderResult = await admin
          .from("orders")
          .select("id, status, screenshot_path")
          .eq("id", folder)
          .maybeSingle<{ id: string; status: string; screenshot_path: string | null }>();
        if (orderResult.error) {
          errors.push(`orphan order ${folder}: ${orderResult.error.message}`);
          continue;
        }

        let stalePaths: string[];
        if (!orderResult.data) {
          stalePaths = files.map((file) => `${folder}/${file.name}`);
        } else if (orderResult.data.status === "awaiting_payment") {
          // Customer may have uploaded a proof before submitting — keep.
          stalePaths = [];
        } else {
          stalePaths = files
            .map((file) => `${folder}/${file.name}`)
            .filter((filePath) => filePath !== orderResult.data?.screenshot_path);
        }

        if (stalePaths.length > 0) {
          const removed = await bucket.remove(stalePaths);
          if (removed.error) {
            errors.push(`orphan remove ${folder}: ${removed.error.message}`);
          } else {
            orphansRemoved += stalePaths.length;
          }
        }
      }
    }
  } catch (error) {
    errors.push(`orphan sweep: ${error instanceof Error ? error.message : String(error)}`);
  }

  // ── (c) Retry failed E3/E4 sends (≤3 attempts, then leave flagged) ─────────
  try {
    const retryable = await admin
      .from("orders")
      .select(
        "id, order_no, status, product_title, email, rejection_reason, delivery_email_attempts",
      )
      .in("status", ["approved", "rejected"])
      .is("delivery_email_sent_at", null)
      .not("delivery_email_error", "is", null)
      .lt("delivery_email_attempts", DELIVERY_MAX_ATTEMPTS)
      .order("updated_at", { ascending: true })
      .limit(RETRY_BATCH_LIMIT);

    if (retryable.error) {
      errors.push(`retry select: ${retryable.error.message}`);
    } else {
      const orders = (retryable.data ?? []) as Array<{
        id: string;
        order_no: string;
        status: string;
        product_title: string;
        email: string | null;
        rejection_reason: string | null;
        delivery_email_attempts: number | null;
      }>;

      for (const order of orders) {
        retriesAttempted += 1;
        const attempts = Number(order.delivery_email_attempts ?? 0) + 1;
        const kind = order.status === "approved" ? "E3" : "E4";

        let ok = false;
        let failure = "unknown error";
        try {
          const result = await sendEmail(
            kind === "E3"
              ? {
                  kind: "E3",
                  to: order.email ?? "",
                  orderId: order.id,
                  orderNo: order.order_no,
                  productTitle: order.product_title,
                }
              : {
                  kind: "E4",
                  to: order.email ?? "",
                  orderId: order.id,
                  orderNo: order.order_no,
                  productTitle: order.product_title,
                  rejectionReason: order.rejection_reason,
                },
          );
          ok = result.ok;
          if (!result.ok) failure = result.error ?? "send failed";
        } catch (error) {
          failure = error instanceof Error ? error.message : String(error);
        }

        if (ok) {
          const updated = await admin
            .from("orders")
            .update({
              delivery_email_sent_at: nowIso,
              delivery_email_error: null,
              delivery_email_attempts: attempts,
              updated_at: nowIso,
            })
            .eq("id", order.id);
          if (updated.error) {
            errors.push(`retry update ${order.id}: ${updated.error.message}`);
          } else {
            retriesSucceeded += 1;
          }
        } else {
          const updated = await admin
            .from("orders")
            .update({
              delivery_email_error: failure.slice(0, 500),
              delivery_email_attempts: attempts,
              updated_at: nowIso,
            })
            .eq("id", order.id);
          if (updated.error) {
            errors.push(`retry update ${order.id}: ${updated.error.message}`);
          } else if (attempts >= DELIVERY_MAX_ATTEMPTS) {
            retryFlagged += 1;
          }
        }
      }
    }
  } catch (error) {
    errors.push(`retry: ${error instanceof Error ? error.message : String(error)}`);
  }

  return {
    ok: errors.length === 0,
    purgedOrders,
    purgedFiles,
    orphansRemoved,
    retriesAttempted,
    retriesSucceeded,
    retryFlagged,
    durationMs: Date.now() - startedAt,
    errors,
  };
}
