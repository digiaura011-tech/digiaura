import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { LogoutButton } from "@/components/auth/logout-button";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, SUPPORT_EMAIL, formatUsdExact } from "@/lib/site";

/**
 * `/account` (FR-5, T5.3): the customer's orders with status badges, the
 * awaiting-payment shortcut, the one-code-path Download button (FR-5.4 →
 * `/api/download/[orderId]`), the rejection reason, plus account settings
 * (FR-5.6: view email, change password, logout). `noindex` (FR-5.1).
 */
export const metadata: Metadata = {
  title: "My account",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

/** Awaiting-payment orders are purged by the hourly job after 48 h (FR-4.1). */
const AWAITING_PURGE_MS = 48 * 60 * 60 * 1000;

type OrderRow = {
  id: string;
  order_no: string;
  created_at: string;
  amount_usd: number;
  status: string;
  payment_method_name: string | null;
  rejection_reason: string | null;
  product_id: string;
  product_title: string;
};

type Badge = { label: string; className: string };

const STATUS_BADGES: Record<string, Badge> = {
  awaiting_payment: { label: "Awaiting payment", className: "bg-amber-100 text-amber-800" },
  pending: { label: "Pending review", className: "bg-stone-200 text-stone-700" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
};

/**
 * Awaiting-payment rows the hourly purge already considers dead (48 h) are not
 * shown, so the list always matches what the server keeps (AC-17h).
 */
function visibleOrders(rows: OrderRow[]): OrderRow[] {
  const now = Date.now();
  return rows.filter((order) => {
    if (order.status !== "awaiting_payment") return true;
    const created = Date.parse(order.created_at);
    if (Number.isNaN(created)) return false;
    return now - created < AWAITING_PURGE_MS;
  });
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function actionLink(slug: string | null | undefined, label: string) {
  if (!slug) return null;
  return (
    <Link
      href={`/checkout/${slug}`}
      className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
    >
      {label}
    </Link>
  );
}

export default async function AccountPage() {
  const guard = await requireUser();
  if (!guard.ok) redirect("/login?next=/account");
  const user = guard.user;

  const admin = createAdminClient();

  let orders: OrderRow[] = [];
  let loadFailed = false;
  let slugs = new Map<string, string>();

  try {
    const result = await admin
      .from("orders")
      .select(
        "id, order_no, created_at, amount_usd, status, payment_method_name, rejection_reason, product_id, product_title",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (result.error) {
      loadFailed = true;
      console.error(`[account] orders query failed: ${result.error.message}`);
    } else {
      orders = visibleOrders((result.data ?? []) as OrderRow[]);

      const productIds = [...new Set(orders.map((order) => order.product_id))];
      if (productIds.length > 0) {
        const products = await admin
          .from("products")
          .select("id, slug")
          .in("id", productIds);
        if (!products.error) {
          slugs = new Map(
            ((products.data ?? []) as Array<{ id: string; slug: string }>).map((row) => [
              row.id,
              row.slug,
            ]),
          );
        }
      }
    }
  } catch (error) {
    loadFailed = true;
    console.error(
      `[account] load failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
            Your account
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
            My orders
          </h1>
          <p className="text-sm leading-relaxed text-stone-600">
            Signed in as <span className="font-medium text-stone-900">{user.email}</span>
          </p>
        </div>
        <LogoutButton />
      </header>

      {/* ── Orders (FR-5.2 – FR-5.5) ─────────────────────────────────────── */}
      <section className="mb-10 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        {loadFailed ? (
          <div className="space-y-2 p-6">
            <p className="text-sm font-medium text-stone-900">
              We could not load your orders right now.
            </p>
            <p className="text-sm text-stone-600">
              Please refresh, or contact {SUPPORT_EMAIL} with your order number.
            </p>
          </div>
        ) : orders.length === 0 ? (
          <div className="space-y-3 p-6 text-center sm:p-10">
            <p className="text-base font-medium text-stone-900">No orders yet</p>
            <p className="text-sm leading-relaxed text-stone-600">
              When you order, it shows up here with its status, download and any notes
              from our review.
            </p>
            <Link
              href="/digital-assets"
              className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-700"
            >
              Browse digital assets
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-stone-200">
            {orders.map((order) => {
              const badge = STATUS_BADGES[order.status] ?? {
                label: order.status,
                className: "bg-stone-100 text-stone-700",
              };
              const slug = slugs.get(order.product_id);
              return (
                <li key={order.id} className="space-y-3 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-stone-900">
                        {order.product_title}
                      </p>
                      <p className="text-xs text-stone-500">
                        {order.order_no} · {formatDate(order.created_at)}
                        {order.payment_method_name
                          ? ` · ${order.payment_method_name}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-sm font-semibold text-stone-900">
                        {formatUsdExact(Number(order.amount_usd))}
                      </span>
                    </div>
                  </div>

                  {order.status === "awaiting_payment" ? (
                    <p className="text-sm text-stone-600">
                      Complete your payment to submit this order for review.{" "}
                      {actionLink(slug, "Complete payment")}
                    </p>
                  ) : null}

                  {order.status === "rejected" ? (
                    <div className="space-y-2 rounded-2xl border border-red-100 bg-red-50 p-4">
                      <p className="text-sm font-medium text-red-800">
                        Reason: {order.rejection_reason || "No reason was recorded."}
                      </p>
                      <p className="text-sm text-red-700">
                        Order again with a corrected transaction reference —{" "}
                        {actionLink(slug, "Order again")} or contact {SUPPORT_EMAIL}.
                      </p>
                    </div>
                  ) : null}

                  {order.status === "approved" ? (
                    <div className="flex flex-wrap items-center gap-4">
                      <a
                        href={`/api/download/${order.id}`}
                        className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
                      >
                        Download
                      </a>
                      <span className="text-xs text-stone-500">
                        One link, valid for this order — you can download it again from
                        here any time.
                      </span>
                    </div>
                  ) : null}

                  {order.status === "pending" ? (
                    <p className="text-sm text-stone-600">
                      We are reviewing your payment and will email your download link as
                      soon as it is approved.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Account settings (FR-5.6) ────────────────────────────────────── */}
      <section className="grid gap-6 sm:grid-cols-2">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-lg font-semibold text-stone-900">Your details</h2>
          <p className="mb-4 text-sm text-stone-600">
            Your orders are tied to this email address.
          </p>
          <p className="text-sm">
            <span className="text-stone-500">Email:</span>{" "}
            <span className="font-medium text-stone-900">{user.email}</span>
          </p>
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-lg font-semibold text-stone-900">Change password</h2>
          <p className="mb-4 text-sm text-stone-600">
            Enter your current password to set a new one.
          </p>
          <ChangePasswordForm />
        </div>
      </section>
    </div>
  );
}
