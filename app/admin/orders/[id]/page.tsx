import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { OrderNotes } from "@/components/admin/order-notes";
import { OrderReviewActions } from "@/components/admin/order-actions";
import { STATUS_BADGES } from "@/lib/admin/queue";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, formatUsdExact } from "@/lib/site";

/**
 * `/admin/orders/[id]` (FR-6.4, T6.5): customer + payment details, the
 * payment screenshot at full size (short-lived signed URL), the
 * duplicate-transaction warning (FR-6.6 — matches any other order,
 * including rejected ones), admin notes, and (T6.6) the approve / reject /
 * resend actions. Guarded by app/admin/layout.tsx (role + aal2); every
 * mutation re-checks in its server action.
 */
export const metadata: Metadata = {
  title: "Order detail",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Private bucket holding the uploaded payment proofs (FR-4.8). */
const PROOF_BUCKET = "payment-proofs";
/** Admin viewing window — long enough to inspect, short-lived still (FR-9.5 spirit). */
const PROOF_SIGNED_URL_SECONDS = 300;

type OrderRow = {
  id: string;
  order_no: string;
  status: string;
  amount_usd: number | string;
  created_at: string;
  updated_at: string;
  full_name: string;
  email: string;
  phone: string;
  transaction_id: string | null;
  screenshot_path: string | null;
  rejection_reason: string | null;
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  delivery_email_sent_at: string | null;
  delivery_email_error: string | null;
  delivery_email_attempts: number | null;
  download_count: number | null;
  last_downloaded_at: string | null;
  product_title: string;
  payment_method_name: string | null;
};

type DuplicateRow = {
  id: string;
  order_no: string;
  status: string;
  created_at: string;
  email: string;
};

const ORDER_SELECT = [
  "id",
  "order_no",
  "status",
  "amount_usd",
  "created_at",
  "updated_at",
  "full_name",
  "email",
  "phone",
  "transaction_id",
  "screenshot_path",
  "rejection_reason",
  "admin_notes",
  "reviewed_by",
  "reviewed_at",
  "delivery_email_sent_at",
  "delivery_email_error",
  "delivery_email_attempts",
  "download_count",
  "last_downloaded_at",
  "product_title",
  "payment_method_name",
].join(", ");

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-stone-100 py-2.5 last:border-b-0">
      <dt className="text-sm text-stone-500">{label}</dt>
      <dd className="text-right text-sm font-medium text-stone-900">{value}</dd>
    </div>
  );
}

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("orders")
    .select(ORDER_SELECT)
    .eq("id", id)
    .maybeSingle<OrderRow>();

  if (error) {
    console.error(`[admin] order load failed for ${id}: ${error.message}`);
    throw new Error("Could not load this order.");
  }
  if (!data) notFound();
  const order = data;

  // Full-size proof (FR-6.4): 5-minute signed URL, never a permanent link.
  let screenshotUrl: string | null = null;
  if (order.screenshot_path) {
    const signed = await admin.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(order.screenshot_path, PROOF_SIGNED_URL_SECONDS);
    if (!signed.error && signed.data?.signedUrl) {
      screenshotUrl = signed.data.signedUrl;
    } else {
      console.error(
        `[admin] proof signed url failed for ${id}: ${signed.error?.message ?? "no url"}`,
      );
    }
  }

  // Duplicate-transaction warning (FR-6.6): any other order with the same
  // transaction id — including rejected ones, which do not block resubmits.
  let duplicates: DuplicateRow[] = [];
  if (order.transaction_id) {
    const matches = await admin
      .from("orders")
      .select("id, order_no, status, created_at, email")
      .eq("transaction_id", order.transaction_id)
      .neq("id", order.id)
      .order("created_at", { ascending: false })
      .limit(5);
    if (matches.error) {
      console.error(`[admin] duplicate check failed for ${id}: ${matches.error.message}`);
    } else {
      duplicates = (matches.data ?? []) as DuplicateRow[];
    }
  }

  const badge = STATUS_BADGES[order.status] ?? {
    label: order.status,
    className: "bg-stone-100 text-stone-700",
  };
  const amount = Number(order.amount_usd);

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <Link
          href="/admin"
          className="text-sm font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
        >
          ← Back to review queue
        </Link>
      </nav>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">
          {order.order_no}
        </h1>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>
        <span className="text-lg font-semibold text-stone-900">
          {formatUsdExact(amount)}
        </span>
      </header>

      {/* ── Duplicate-transaction warning (FR-6.6) ───────────────────────── */}
      {duplicates.length > 0 ? (
        <section
          aria-label="Duplicate transaction warning"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm"
        >
          <p className="text-sm font-semibold text-amber-900">
            ⚠ Same transaction ID on {duplicates.length} other order
            {duplicates.length > 1 ? "s" : ""}
          </p>
          <p className="mt-1 text-sm text-amber-800">
            Check these before approving — one transfer must not pay twice.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {duplicates.map((match) => (
              <li key={match.id}>
                <Link
                  href={`/admin/orders/${match.id}`}
                  className="font-medium underline decoration-amber-700 decoration-2 underline-offset-4"
                >
                  {match.order_no}
                </Link>
                {" · "}
                {STATUS_BADGES[match.status]?.label ?? match.status}
                {" · "}
                {formatDateTime(match.created_at)} · {match.email}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Left: proof + customer + payment ───────────────────────────── */}
        <div className="space-y-6">
          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">
              Payment proof
            </h2>
            {screenshotUrl ? (
              <div className="mt-3">
                {/* Signed Supabase URL — plain img keeps it out of the image pipeline. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={screenshotUrl}
                  alt={`Payment screenshot for order ${order.order_no}`}
                  className="w-full rounded-xl border border-stone-200"
                />
                <p className="mt-2 text-xs text-stone-500">
                  Full-size proof · link expires in 5 minutes (reload for a fresh one).
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-stone-600">
                No screenshot was uploaded with this order.
              </p>
            )}
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Customer</h2>
            <dl className="mt-2">
              <DetailRow label="Name" value={order.full_name} />
              <DetailRow label="Email" value={order.email} />
              <DetailRow label="Phone" value={order.phone} />
            </dl>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Payment</h2>
            <dl className="mt-2">
              <DetailRow label="Amount" value={formatUsdExact(amount)} />
              <DetailRow
                label="Method"
                value={order.payment_method_name ?? "—"}
              />
              <DetailRow
                label="Transaction ID"
                value={
                  order.transaction_id ? (
                    <span className="font-mono text-xs sm:text-sm">
                      {order.transaction_id}
                    </span>
                  ) : (
                    "—"
                  )
                }
              />
              <DetailRow label="Placed (UTC)" value={formatDateTime(order.created_at)} />
              <DetailRow label="Submitted / updated" value={formatDateTime(order.updated_at)} />
            </dl>
          </section>
        </div>

        {/* ── Right: actions (T6.6), notes, review + delivery state ──────── */}
        <div className="space-y-6">
          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Decision</h2>
            <p className="mt-1 text-sm text-stone-600">
              {order.status === "pending"
                ? "Approve sends the download link (E3); Reject requires a reason and emails it (E4)."
                : order.status === "approved"
                  ? "The customer can download from their account — resend the email any time with a fresh link."
                  : order.status === "awaiting_payment"
                    ? "The customer has not submitted payment proof yet."
                    : "A decision has already been recorded on this order."}
            </p>
            <div className="mt-3">
              <OrderReviewActions orderId={order.id} status={order.status} />
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Review</h2>
            <dl className="mt-2">
              <DetailRow label="Status" value={badge.label} />
              <DetailRow label="Reviewed by" value={order.reviewed_by ?? "—"} />
              <DetailRow label="Reviewed at (UTC)" value={formatDateTime(order.reviewed_at)} />
              {order.status === "rejected" ? (
                <DetailRow
                  label="Rejection reason"
                  value={
                    <span className="max-w-[16rem] text-right">
                      {order.rejection_reason || "—"}
                    </span>
                  }
                />
              ) : null}
              <DetailRow
                label="Delivery email"
                value={
                  order.delivery_email_sent_at ? (
                    `sent ${formatDateTime(order.delivery_email_sent_at)}`
                  ) : order.delivery_email_error ? (
                    <span className="text-red-700">
                      failed ({Number(order.delivery_email_attempts ?? 0)} attempts)
                    </span>
                  ) : (
                    "not sent yet"
                  )
                }
              />
              {order.status === "approved" ? (
                <DetailRow
                  label="Downloads"
                  value={`${Number(order.download_count ?? 0)} · last ${formatDateTime(order.last_downloaded_at)}`}
                />
              ) : null}
            </dl>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <OrderNotes orderId={order.id} initialNotes={order.admin_notes} />
          </section>
        </div>
      </div>
    </div>
  );
}
