import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { LogoutButton } from "@/components/auth/logout-button";
import { ProductCover } from "@/components/product-cover";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOINDEX_ROBOTS, SUPPORT_EMAIL, formatUsdExact } from "@/lib/site";
import { DownloadIcon, LockIcon, MailIcon, PackageIcon } from "@/components/ui/icons";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon2,
  HourglassIcon,
  LogOutIcon,
} from "@/components/ui/template-icons";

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

type ProductRef = { slug: string; cover_image_path: string | null };

type Badge = { label: string; className: string };

const STATUS_BADGES: Record<string, Badge> = {
  awaiting_payment: { label: "Awaiting payment", className: "bg-ink-950/[0.06] text-ink-700" },
  pending: { label: "Pending review", className: "bg-amber-100 text-[#5C4200]" },
  approved: { label: "Approved", className: "bg-aura-50 text-aura-700" },
  rejected: { label: "Payment not verified", className: "bg-red-50 text-red-700" },
};

/** Status icons — decorative; the badge label carries the meaning. */
const STATUS_ICONS: Record<string, typeof ClockIcon2> = {
  awaiting_payment: ClockIcon2,
  pending: HourglassIcon,
  approved: CheckCircleIcon,
  rejected: AlertCircleIcon,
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
      className="font-medium text-aura-600 underline underline-offset-4"
    >
      {label}
    </Link>
  );
}

/** First name from the name saved at checkout (user_metadata.full_name), if any. */
function firstNameOf(metadata: unknown): string | undefined {
  if (!metadata || typeof metadata !== "object") return undefined;
  const fullName = (metadata as { full_name?: unknown }).full_name;
  if (typeof fullName !== "string") return undefined;
  return fullName.trim().split(/\s+/)[0] || undefined;
}

export default async function AccountPage() {
  const guard = await requireUser();
  if (!guard.ok) redirect("/login?next=/account");
  const user = guard.user;

  const admin = createAdminClient();

  let orders: OrderRow[] = [];
  let loadFailed = false;
  let products = new Map<string, ProductRef>();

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
        const productRows = await admin
          .from("products")
          .select("id, slug, cover_image_path")
          .in("id", productIds);
        if (!productRows.error) {
          products = new Map(
            (
              (productRows.data ?? []) as Array<{ id: string; slug: string; cover_image_path: string | null }>
            ).map((row) => [row.id, { slug: row.slug, cover_image_path: row.cover_image_path ?? null }]),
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

  const email = user.email ?? "";
  const firstName = firstNameOf(user.user_metadata);

  return (
    <div className="container-page max-w-5xl py-10 sm:py-14">
      {/* Welcome header */}
      <section
        aria-labelledby="account-title"
        className="on-dark relative isolate overflow-hidden rounded-[28px] bg-ink-950 p-7 text-white sm:p-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-aura-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 left-10 -z-10 size-72 rounded-full bg-violet-glow/25 blur-3xl"
        />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden="true"
              className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/10 font-display text-xl font-extrabold text-aura-400 uppercase"
            >
              {(firstName || email || "?").slice(0, 1)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-[0.14em] text-aura-400 uppercase">My account</p>
              <h1
                id="account-title"
                className="mt-1 text-[28px] leading-tight font-extrabold text-white sm:text-[34px]"
              >
                {firstName ? `Welcome back, ${firstName}` : "Your orders"}
              </h1>
              <p className="mt-1 text-sm [overflow-wrap:anywhere] text-white/70">Signed in as {email}</p>
            </div>
          </div>
          <LogoutButton
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/25 px-5 text-[15px] font-semibold whitespace-nowrap text-white transition-colors hover:border-white/50 hover:bg-white/5 disabled:pointer-events-none disabled:opacity-55"
            icon={<LogOutIcon size={16} />}
          />
        </div>
      </section>

      {/* ── Orders (FR-5.2 – FR-5.5) ─────────────────────────────────────── */}
      <section aria-labelledby="orders-title" className="mt-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h2 id="orders-title" className="text-2xl font-bold text-ink-950">
            Your orders
          </h2>
          {!loadFailed && orders.length > 0 ? (
            <p className="tabular text-sm text-ink-500">
              {orders.length} {orders.length === 1 ? "order" : "orders"}
            </p>
          ) : null}
        </div>

        {loadFailed ? (
          <div className="flex gap-3 rounded-[22px] border border-line bg-white p-6 shadow-card">
            <AlertCircleIcon size={20} className="mt-0.5 shrink-0 text-red-700" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink-950">We could not load your orders right now.</p>
              <p className="text-sm text-ink-500">
                Please refresh, or contact {SUPPORT_EMAIL} with your order number.
              </p>
            </div>
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-line-strong bg-white px-6 py-14 text-center">
            <span
              aria-hidden="true"
              className="mx-auto grid size-12 place-items-center rounded-2xl bg-aura-50 text-aura-600"
            >
              <PackageIcon size={22} />
            </span>
            <p className="mt-4 font-display text-lg font-bold text-ink-950">No orders yet</p>
            <p className="mx-auto mt-1 max-w-md text-[15px] text-ink-500">
              When you buy a product, it appears here with its status and download.
            </p>
            <Link
              href="/digital-assets"
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-aura-600 px-5 text-[15px] font-semibold text-white shadow-card hover:bg-aura-700"
            >
              Browse products
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {orders.map((order) => {
              const badge = STATUS_BADGES[order.status] ?? {
                label: order.status,
                className: "bg-ink-950/[0.06] text-ink-700",
              };
              const BadgeIcon = STATUS_ICONS[order.status] ?? ClockIcon2;
              const product = products.get(order.product_id);
              const slug = product?.slug;
              return (
                <li
                  key={order.id}
                  className="overflow-hidden rounded-[22px] border border-line bg-white shadow-card transition-shadow hover:shadow-lift"
                >
                  <div className="flex gap-4 p-5 sm:gap-5 sm:p-6">
                    {product ? (
                      <Link
                        href={`/product/${product.slug}`}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="w-20 shrink-0 self-start overflow-hidden rounded-xl ring-1 ring-line sm:w-40"
                      >
                        <ProductCover
                          path={product.cover_image_path}
                          title={order.product_title}
                          sizes="160px"
                          compact
                          decorative
                        />
                      </Link>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="min-w-0 font-sans text-[17px] font-semibold text-ink-950">
                          {product ? (
                            <Link href={`/product/${product.slug}`} className="hover:text-aura-700">
                              {order.product_title}
                            </Link>
                          ) : (
                            order.product_title
                          )}
                        </h3>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${badge.className}`}
                        >
                          <BadgeIcon size={16} />
                          {badge.label}
                        </span>
                      </div>
                      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                        <div>
                          <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Reference</dt>
                          <dd className="tabular mt-0.5 font-semibold [overflow-wrap:anywhere] text-ink-950">
                            {order.order_no}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Date</dt>
                          <dd className="mt-0.5 font-semibold text-ink-950">{formatDate(order.created_at)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Amount</dt>
                          <dd className="tabular mt-0.5 font-semibold text-ink-950">
                            {formatUsdExact(Number(order.amount_usd))}
                          </dd>
                        </div>
                      </dl>
                      {order.payment_method_name ? (
                        <p className="mt-2 text-xs text-ink-500">Paid via {order.payment_method_name}</p>
                      ) : null}

                      {order.status === "awaiting_payment" ? (
                        <p className="mt-3 text-sm text-ink-500">
                          We haven&apos;t received your payment proof yet. Orders without payment proof are removed after
                          48 hours. {actionLink(slug, "Complete payment")}
                        </p>
                      ) : null}

                      {order.status === "rejected" ? (
                        <p className="mt-4 flex gap-2.5 rounded-lg bg-red-50 p-3.5 text-sm text-ink-700">
                          <AlertCircleIcon size={18} className="mt-0.5 shrink-0 text-red-700" />
                          <span>
                            <strong className="text-ink-950">Reason:</strong>{" "}
                            {order.rejection_reason || "No reason was recorded."} Order again with a corrected
                            transaction reference — {actionLink(slug, "Order again")} or email{" "}
                            <a
                              className="font-medium text-aura-600 underline underline-offset-4"
                              href={`mailto:${SUPPORT_EMAIL}`}
                            >
                              {SUPPORT_EMAIL}
                            </a>
                            .
                          </span>
                        </p>
                      ) : null}

                      {order.status === "pending" ? (
                        <p className="mt-3 text-sm text-ink-500">
                          We&apos;re checking your payment. Your download link is emailed within 24 hours of your
                          order.
                        </p>
                      ) : null}

                      {order.status === "approved" ? (
                        <>
                          <p className="mt-3 text-sm text-ink-500">Your files are ready.</p>
                          <a
                            href={`/api/download/${order.id}`}
                            className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-aura-600 px-4 text-sm font-semibold text-white hover:bg-aura-700"
                          >
                            <DownloadIcon size={16} />
                            Download files
                          </a>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Account settings (FR-5.6) ────────────────────────────────────── */}
      <section aria-labelledby="settings-title" className="mt-10">
        <h2 id="settings-title" className="mb-5 text-2xl font-bold text-ink-950">
          Account settings
        </h2>
        <div className="grid gap-4 md:grid-cols-2 md:items-start">
          <div className="rounded-[22px] border border-line bg-white p-6 shadow-card">
            <h3 className="font-sans text-[17px] font-semibold text-ink-950">Your details</h3>
            <p className="mt-1 mb-4 text-sm text-ink-500">Your orders are tied to this email address.</p>
            <p className="flex items-center gap-2 rounded-lg bg-paper px-3.5 py-2.5 text-sm ring-1 ring-line">
              <MailIcon size={16} className="shrink-0 text-aura-600" />
              <span className="text-ink-500">Email:</span>{" "}
              <span className="min-w-0 truncate font-medium text-ink-950">{user.email}</span>
            </p>
          </div>

          <div className="rounded-[22px] border border-line bg-white p-6 shadow-card">
            <h3 className="flex items-center gap-2 font-sans text-[17px] font-semibold text-ink-950">
              <LockIcon size={18} className="text-aura-600" />
              Change password
            </h3>
            <p className="mt-1 mb-4 text-sm text-ink-500">Enter your current password to set a new one.</p>
            <ChangePasswordForm />
          </div>
        </div>
      </section>

      <p className="mt-10 flex flex-wrap items-center gap-2 rounded-2xl bg-paper p-5 text-sm text-ink-700 ring-1 ring-line">
        <MailIcon size={18} className="text-aura-600" />
        Questions about an order? Email{" "}
        <a className="font-medium text-aura-700 underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}`}>
          {SUPPORT_EMAIL}
        </a>{" "}
        with your order reference.
      </p>
    </div>
  );
}
