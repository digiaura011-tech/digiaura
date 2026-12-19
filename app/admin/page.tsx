import type { Metadata } from "next";
import {
  formatAge,
  isOverduePending,
  parseQueueFilters,
  subcategoryIdsForRoot,
  sumAmounts,
  type QueueStatus,
} from "@/lib/admin/queue";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  NOINDEX_ROBOTS,
  ROOTS,
  ROOT_SLUGS,
  formatUsdExact,
} from "@/lib/site";

/**
 * `/admin` review queue (FR-6.3, T6.4): counters (pending, approved today,
 * total revenue), newest-first order table, filters by status and by root
 * category (derived from the ordered product's category), and a red
 * highlight for pending orders older than 20 hours. Guard + nav live in
 * app/admin/layout.tsx.
 */
export const metadata: Metadata = {
  title: "Review queue",
  robots: NOINDEX_ROBOTS,
};

export const dynamic = "force-dynamic";

/** Newest-first bound for one screen; the footnote says so when it is hit. */
const ROW_LIMIT = 200;

const ORDER_COLUMNS =
  "id, order_no, status, amount_usd, created_at, product_title, full_name, email, transaction_id, screenshot_path";

type QueueRow = {
  id: string;
  order_no: string;
  status: string;
  amount_usd: number | string;
  created_at: string;
  product_title: string;
  full_name: string;
  email: string;
  transaction_id: string | null;
  screenshot_path: string | null;
};

type CategoryRow = { id: string; slug: string; parent_id: string | null };

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  awaiting_payment: { label: "Awaiting payment", className: "bg-amber-100 text-amber-800" },
  pending: { label: "Pending review", className: "bg-stone-200 text-stone-700" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
};

const STATUS_OPTIONS: Array<{ value: QueueStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "awaiting_payment", label: "Awaiting payment" },
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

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

/** Request-time clock for age/overdue rendering (kept out of the component body). */
function requestTimeMs(): number {
  return Date.now();
}

type Counters = { pending: number; approvedToday: number; revenue: number };

async function loadCounters(nowMs: number): Promise<Counters | null> {
  try {
    const admin = createAdminClient();
    // "Approved today" uses reviewed_at (set by the approve action) on the
    // UTC day boundary — same UTC convention as the email quota counter.
    const utcDay = `${new Date(nowMs).toISOString().slice(0, 10)}T00:00:00.000Z`;

    const [pending, approvedToday, revenue] = await Promise.all([
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "approved")
        .gte("reviewed_at", utcDay),
      admin.from("orders").select("amount_usd").eq("status", "approved"),
    ]);
    if (pending.error || approvedToday.error || revenue.error) {
      throw pending.error ?? approvedToday.error ?? revenue.error;
    }
    return {
      pending: pending.count ?? 0,
      approvedToday: approvedToday.count ?? 0,
      revenue: sumAmounts(
        (revenue.data ?? []).map((row) => (row as { amount_usd: number | string }).amount_usd),
      ),
    };
  } catch (error) {
    console.error(
      `[admin] counters failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

export default async function AdminQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseQueueFilters(params);
  const nowMs = requestTimeMs();
  const admin = createAdminClient();

  const [counters, categoriesResult] = await Promise.all([
    loadCounters(nowMs),
    admin.from("categories").select("id, slug, parent_id"),
  ]);
  const categories = (categoriesResult.data ?? []) as CategoryRow[];

  let rows: QueueRow[] = [];
  let loadFailed = false;
  try {
    const byRoot = filters.root !== "all";
    let query = admin
      .from("orders")
      .select(byRoot ? `${ORDER_COLUMNS}, products!inner(category_id)` : ORDER_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(ROW_LIMIT);
    if (filters.status !== "all") {
      query = query.eq("status", filters.status);
    }

    if (byRoot) {
      // Root is derived: orders → product → subcategory → its parent root.
      const subcategoryIds = subcategoryIdsForRoot(categories, filters.root);
      if (subcategoryIds.length === 0) {
        rows = [];
      } else {
        const result = await query.in("products.category_id", subcategoryIds);
        if (result.error) throw result.error;
        rows = (result.data ?? []) as unknown as QueueRow[];
      }
    } else {
      const result = await query;
      if (result.error) throw result.error;
      rows = (result.data ?? []) as unknown as QueueRow[];
    }
  } catch (error) {
    loadFailed = true;
    console.error(
      `[admin] queue query failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const filtered = filters.status !== "all" || filters.root !== "all";

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Payments
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Review queue</h1>
        <p className="text-sm leading-relaxed text-stone-600">
          Approve or reject submitted bank transfers — every pending order should be
          reviewed within the 24-hour delivery promise.
        </p>
      </header>

      {/* ── Counters (FR-6.3) ─────────────────────────────────────────────── */}
      <section aria-label="Queue counters" className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            Pending review
          </p>
          <p className="mt-1 text-3xl font-bold text-stone-900">
            {counters ? counters.pending : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            Approved today
          </p>
          <p className="mt-1 text-3xl font-bold text-stone-900">
            {counters ? counters.approvedToday : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
            Total revenue
          </p>
          <p className="mt-1 text-3xl font-bold text-stone-900">
            {counters ? formatUsdExact(counters.revenue) : "—"}
          </p>
        </div>
      </section>

      {/* ── Filters (status + root category) ──────────────────────────────── */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="queue-status"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              Status
            </label>
            <select
              id="queue-status"
              name="status"
              defaultValue={filters.status}
              className="rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="queue-root"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              Category
            </label>
            <select
              id="queue-root"
              name="root"
              defaultValue={filters.root}
              className="rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
            >
              <option value="all">All categories</option>
              {ROOT_SLUGS.map((slug) => (
                <option key={slug} value={slug}>
                  {ROOTS[slug].name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
          >
            Apply filters
          </button>
          {filtered ? (
            <a
              href="/admin"
              className="px-1 py-2.5 text-sm font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4"
            >
              Reset
            </a>
          ) : null}
        </form>
      </section>

      {/* ── Orders, newest first ──────────────────────────────────────────── */}
      <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        {loadFailed ? (
          <div className="p-6">
            <p className="text-sm font-medium text-stone-900">
              We could not load the queue right now.
            </p>
            <p className="mt-1 text-sm text-stone-600">Refresh the page to try again.</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-center sm:p-10">
            <p className="text-base font-medium text-stone-900">
              {filtered ? "No orders match these filters" : "No orders yet"}
            </p>
            <p className="mt-1 text-sm text-stone-600">
              {filtered
                ? "Try a different status or category."
                : "Submitted orders appear here for review."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Order</th>
                  <th scope="col" className="px-4 py-3">Placed</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Product</th>
                  <th scope="col" className="px-4 py-3">Customer</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount</th>
                  <th scope="col" className="px-4 py-3">Transaction</th>
                  <th scope="col" className="px-4 py-3">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {rows.map((row) => {
                  const badge = STATUS_BADGES[row.status] ?? {
                    label: row.status,
                    className: "bg-stone-100 text-stone-700",
                  };
                  const overdue = isOverduePending(row, nowMs);
                  return (
                    <tr
                      key={row.id}
                      className={overdue ? "bg-red-50" : "bg-white"}
                    >
                      <td className="px-4 py-3 font-medium text-stone-900">
                        {row.order_no}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        <span className="block">{formatDate(row.created_at)}</span>
                        <span
                          className={`block text-xs ${overdue ? "font-semibold text-red-700" : "text-stone-500"}`}
                        >
                          {overdue ? "⚠ " : ""}
                          {formatAge(row.created_at, nowMs)} old
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="max-w-[14rem] truncate px-4 py-3 text-stone-700">
                        {row.product_title}
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        <span className="block">{row.full_name}</span>
                        <span className="block text-xs text-stone-500">{row.email}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-stone-900">
                        {formatUsdExact(Number(row.amount_usd))}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {row.transaction_id || "—"}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {row.screenshot_path ? "✓" : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loadFailed && rows.length === ROW_LIMIT ? (
          <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500">
            Showing the newest {ROW_LIMIT} orders — narrow the filters to see older ones.
          </p>
        ) : null}
      </section>
    </div>
  );
}
