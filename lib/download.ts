/**
 * Download tokens and the single download code path (FR-9, T5.4/T5.5).
 *
 * One route — `GET /api/download/[orderId]` — authorizes a request either by
 *  * session: the signed-in user owns the order, or
 *  * token:   the raw token from the E3 link matches the SHA-256 hash stored
 *             on the order (constant-time compare, never logged in full).
 *
 * Token rules (FR-9.1/9.3):
 *  - 90-day expiry (`download_token_expires_at`), 50-download cap (`download_count`),
 *    revocable by clearing the hash (raw token is never stored).
 *  - a successful issue records `last_downloaded_at` and increments
 *    `download_count` (best-effort, optimistic retry — audit only).
 *
 * The route only ever hands back a **60-second signed URL** for the private
 * `products` bucket and a 302 — file bytes never transit the Node process
 * (FR-9.5, Hostinger 120 s timeout / 1 GB RAM).
 *
 * No server-only imports: unit tests exercise the pure helpers and the core
 * with a stub Supabase client.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Token lifetime (FR-9.1). */
export const DOWNLOAD_TOKEN_TTL_DAYS = 90;
/** Maximum downloads per issued token (FR-9.1). */
export const DOWNLOAD_MAX_COUNT = 50;
/** Signed URL lifetime handed to the customer (FR-9.1). */
export const DOWNLOAD_SIGNED_URL_SECONDS = 60;
/** Private bucket holding the deliverable files (FR-8.4). */
export const DOWNLOAD_BUCKET = "products";

export type DownloadFailureReason =
  | "not_found"
  | "unauthorized"
  | "forbidden"
  | "not_approved"
  | "token_revoked"
  | "token_expired"
  | "download_limit"
  | "no_file"
  | "signed_url_failed";

export type DownloadFailure = { ok: false; reason: DownloadFailureReason };
export type DownloadIssued = {
  ok: true;
  url: string;
  orderId: string;
  fileName: string | null;
};
export type DownloadResult = DownloadIssued | DownloadFailure;

/** HTTP status for each failure reason (route handler mapping). */
export const DOWNLOAD_STATUS: Record<DownloadFailureReason, number> = {
  not_found: 404,
  unauthorized: 401,
  forbidden: 403,
  not_approved: 403,
  token_revoked: 403,
  token_expired: 410,
  download_limit: 410,
  no_file: 404,
  signed_url_failed: 502,
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89abAB][0-9a-f]{3}-[0-9a-f]{12}$/;

type OrderRow = {
  id: string;
  user_id: string | null;
  product_id: string;
  status: string;
  download_token_hash: string | null;
  download_token_expires_at: string | null;
  download_count: number;
};

type ProductRow = {
  file_path: string | null;
  file_name: string | null;
};

// ── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** SHA-256 hex of a raw token — the only form ever persisted. */
export function hashDownloadToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** 256-bit URL-safe raw token + its hash. The raw value is returned once. */
export function mintDownloadToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashDownloadToken(token) };
}

/** Expiry timestamp (ISO) for a token minted at `now`. */
export function downloadTokenExpiry(now: Date): string {
  const expiry = new Date(now.getTime());
  expiry.setUTCDate(expiry.getUTCDate() + DOWNLOAD_TOKEN_TTL_DAYS);
  return expiry.toISOString();
}

/**
 * Constant-time token comparison (FR-9.4): hash the presented raw token and
 * compare digests with `timingSafeEqual`. Length mismatch is rejected before
 * the comparison (digest length is fixed, so this leaks nothing).
 */
export function verifyDownloadToken(
  storedHash: string | null | undefined,
  token: string,
): boolean {
  if (!storedHash || !token) return false;
  const presented = Buffer.from(hashDownloadToken(token), "utf8");
  const stored = Buffer.from(storedHash, "utf8");
  if (presented.length !== stored.length) return false;
  return timingSafeEqual(presented, stored);
}

/** A token is expired when its expiry is missing or in the past (FR-9.1). */
export function isDownloadTokenExpired(
  expiresAt: string | null | undefined,
  now: Date,
): boolean {
  if (!expiresAt) return true;
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return true;
  return expiry <= now.getTime();
}

// ── Core (integration-tested) ────────────────────────────────────────────────

function reason(message: string): DownloadFailure {
  console.error(`[download] ${message}`);
  return { ok: false, reason: "signed_url_failed" };
}

/**
 * Authorize a download request and mint the 60-second signed URL (FR-9.1).
 * Never throws: every failure is a typed reason the route maps to a status.
 */
export async function requestDownloadCore(params: {
  admin: SupabaseClient;
  orderId: string;
  token?: string | null;
  userId?: string | null;
  now?: Date;
}): Promise<DownloadResult> {
  const { admin, token, userId } = params;
  const now = params.now ?? new Date();
  const orderId = params.orderId ?? "";

  if (!UUID_PATTERN.test(orderId)) return { ok: false, reason: "not_found" };

  // No identity at all: refuse before touching the database, so an anonymous
  // probe always gets 401 and can never learn whether an order id exists.
  if (!token && !userId) return { ok: false, reason: "unauthorized" };

  const loaded = await admin
    .from("orders")
    .select(
      "id, user_id, product_id, status, download_token_hash, download_token_expires_at, download_count",
    )
    .eq("id", orderId)
    .maybeSingle<OrderRow>();
  if (loaded.error) {
    return reason(`order lookup failed: ${loaded.error.message}`);
  }
  const order = loaded.data;
  if (!order) return { ok: false, reason: "not_found" };

  // 1) Authorization: raw token (hashed compare) or owning session (FR-9.1).
  const viaToken = Boolean(token);
  if (viaToken) {
    if (!order.download_token_hash) return { ok: false, reason: "token_revoked" };
    if (!verifyDownloadToken(order.download_token_hash, token as string)) {
      return { ok: false, reason: "forbidden" };
    }
    if (isDownloadTokenExpired(order.download_token_expires_at, now)) {
      return { ok: false, reason: "token_expired" };
    }
  } else {
    if (!userId || !order.user_id || order.user_id !== userId) {
      return { ok: false, reason: userId ? "forbidden" : "unauthorized" };
    }
  }

  // 2) Only approved orders deliver files (FR-9.1).
  if (order.status !== "approved") return { ok: false, reason: "not_approved" };

  // 3) Token download cap (FR-9.1) — session downloads are the owner's own
  //    account path and are audited by download_count instead.
  if (viaToken && order.download_count >= DOWNLOAD_MAX_COUNT) {
    return { ok: false, reason: "download_limit" };
  }

  // 4) Deliverable file of the ordered product (snapshot order -> product).
  const product = await admin
    .from("products")
    .select("file_path, file_name")
    .eq("id", order.product_id)
    .maybeSingle<ProductRow>();
  if (product.error) {
    return reason(`product lookup failed: ${product.error.message}`);
  }
  const filePath = product.data?.file_path ?? null;
  if (!filePath) return { ok: false, reason: "no_file" };
  const fileName = product.data?.file_name ?? null;

  // 5) 60-second signed URL from the private bucket (FR-9.1 / FR-9.5). The
  //    `download` option makes Storage send Content-Disposition: attachment —
  //    the file never renders inline in the browser.
  const signed = await admin.storage
    .from(DOWNLOAD_BUCKET)
    .createSignedUrl(filePath, DOWNLOAD_SIGNED_URL_SECONDS, {
      download: fileName ?? true,
    });
  if (signed.error || !signed.data?.signedUrl) {
    return reason(`signed url failed: ${signed.error?.message ?? "no url"}`);
  }

  // 6) Audit fields (FR-9.1): best-effort, optimistic retry on a concurrent
  //    download so the counter never regresses.
  await recordDownload(admin, order, now);

  return {
    ok: true,
    url: signed.data.signedUrl,
    orderId: order.id,
    fileName,
  };
}

async function recordDownload(
  admin: SupabaseClient,
  order: OrderRow,
  now: Date,
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const nextCount = order.download_count + 1;
    const updated = await admin
      .from("orders")
      .update({ download_count: nextCount, last_downloaded_at: now.toISOString() })
      .eq("id", order.id)
      .eq("download_count", order.download_count)
      .select("id");
    if (!updated.error && (updated.data ?? []).length > 0) return;
    if (updated.error) {
      console.error(`[download] audit update failed: ${updated.error.message}`);
      return;
    }
    const reread = await admin
      .from("orders")
      .select("download_count")
      .eq("id", order.id)
      .maybeSingle<{ download_count: number }>();
    if (!reread.data) return;
    order.download_count = reread.data.download_count;
  }
}

// ── Token issuing / revocation (M6 approve → E3; tests; admin) ──────────────

/**
 * Mint a fresh raw token for an approved order and persist only its hash +
 * expiry (FR-9.1). The raw value is returned exactly once — give it to E3.
 */
export async function issueDownloadToken(params: {
  admin: SupabaseClient;
  orderId: string;
  now?: Date;
}): Promise<
  { ok: true; token: string; expiresAt: string } | { ok: false; reason: DownloadFailureReason }
> {
  const { admin } = params;
  const now = params.now ?? new Date();
  const orderId = params.orderId ?? "";
  if (!UUID_PATTERN.test(orderId)) return { ok: false, reason: "not_found" };

  const loaded = await admin
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .maybeSingle<{ id: string; status: string }>();
  if (loaded.error) return { ok: false, reason: "signed_url_failed" };
  if (!loaded.data) return { ok: false, reason: "not_found" };
  if (loaded.data.status !== "approved") return { ok: false, reason: "not_approved" };

  const { token, hash } = mintDownloadToken();
  const expiresAt = downloadTokenExpiry(now);
  const updated = await admin
    .from("orders")
    .update({ download_token_hash: hash, download_token_expires_at: expiresAt })
    .eq("id", orderId)
    .eq("status", "approved")
    .select("id");
  if (updated.error) return { ok: false, reason: "signed_url_failed" };
  if ((updated.data ?? []).length === 0) return { ok: false, reason: "not_approved" };

  return { ok: true, token, expiresAt };
}

/** FR-9.3 revocation: clearing the hash kills the link immediately. */
export async function revokeDownloadToken(params: {
  admin: SupabaseClient;
  orderId: string;
}): Promise<void> {
  const { error } = await params.admin
    .from("orders")
    .update({ download_token_hash: null, download_token_expires_at: null })
    .eq("id", params.orderId);
  if (error) {
    console.error(`[download] revoke failed: ${error.message}`);
  }
}
