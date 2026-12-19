/**
 * Pure helpers for the admin review queue (FR-6.3, plan.md M6 T6.4).
 * No I/O — unit-testable like lib/auth/authorization.ts.
 */
import { ROOT_SLUGS, type RootSlug } from "@/lib/site";

export const QUEUE_STATUSES = [
  "awaiting_payment",
  "pending",
  "approved",
  "rejected",
] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

/** Status badge styling shared by the queue table and the order detail page. */
export const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  awaiting_payment: { label: "Awaiting payment", className: "bg-amber-100 text-amber-800" },
  pending: { label: "Pending review", className: "bg-stone-200 text-stone-700" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
};

export type QueueFilters = {
  status: QueueStatus | "all";
  root: RootSlug | "all";
};

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/** `?status=` / `?root=` from the query string — anything unknown falls back to "all". */
export function parseQueueFilters(input: {
  status?: string | string[];
  root?: string | string[];
}): QueueFilters {
  const statusRaw = firstValue(input.status);
  const rootRaw = firstValue(input.root);
  const status = (QUEUE_STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as QueueStatus)
    : "all";
  const root = (ROOT_SLUGS as readonly string[]).includes(rootRaw)
    ? (rootRaw as RootSlug)
    : "all";
  return { status, root };
}

/** Pending orders older than this are highlighted red (24-hour promise safeguard). */
export const OVERDUE_HOURS = 20;

/** FR-6.3: only `pending` review orders ever go red, and only past 20 hours. */
export function isOverduePending(
  order: { status: string; created_at: string },
  nowMs: number,
): boolean {
  if (order.status !== "pending") return false;
  const created = Date.parse(order.created_at);
  if (Number.isNaN(created)) return false;
  return nowMs - created > OVERDUE_HOURS * 60 * 60 * 1000;
}

/** Compact age label for queue rows: "45m" · "21h" · "3d". */
export function formatAge(iso: string, nowMs: number): string {
  const created = Date.parse(iso);
  if (Number.isNaN(created)) return "";
  const minutes = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/**
 * Subcategory ids belonging to a fixed root, from a flat `categories` listing
 * (roots have `parent_id === null`). The root category itself never matches —
 * products only ever reference subcategories (FR-6.8).
 */
export function subcategoryIdsForRoot(
  categories: Array<{ id: string; slug: string; parent_id: string | null }>,
  rootSlug: string,
): string[] {
  const root = categories.find(
    (category) => category.parent_id === null && category.slug === rootSlug,
  );
  if (!root) return [];
  return categories
    .filter((category) => category.parent_id === root.id)
    .map((category) => category.id);
}

/** Sums numeric(10,2) amounts (PostgREST may return number or numeric string). */
export function sumAmounts(values: Array<number | string | null | undefined>): number {
  const total = values.reduce<number>((sum, value) => {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? sum + parsed : sum;
  }, 0);
  return Math.round(total * 100) / 100;
}
