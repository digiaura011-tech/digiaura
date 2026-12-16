import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Rate-limit primitives (plan.md T1.11):
 *  - checkMemoryRateLimit: in-memory sliding window for general throttling
 *    (per Node process — best effort only).
 *  - hitDbRateLimit: atomic database-backed fixed window on `rate_limits`
 *    via the `rate_limit_hit` RPC — required for security-critical paths
 *    (OTP request/verify, login) because a process restart must not reset them.
 */

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

export type MemoryRateLimitOptions = {
  limit: number;
  windowMs: number;
  /** Inject a clock in tests; defaults to Date.now(). */
  now?: number;
};

const MAX_TRACKED_KEYS = 10_000;
const buckets = new Map<string, number[]>();

function pruneExpired(now: number, windowMs: number): void {
  for (const [key, timestamps] of buckets) {
    const last = timestamps[timestamps.length - 1];
    if (last === undefined || last + windowMs <= now) {
      buckets.delete(key);
    }
  }
}

export function checkMemoryRateLimit(
  key: string,
  options: MemoryRateLimitOptions,
): RateLimitResult {
  const { limit, windowMs } = options;
  if (!key || limit <= 0 || windowMs <= 0) {
    throw new Error("Invalid rate-limit parameters");
  }
  const now = options.now ?? Date.now();
  const windowStart = now - windowMs;

  if (buckets.size >= MAX_TRACKED_KEYS) {
    pruneExpired(now, windowMs);
  }

  const timestamps = (buckets.get(key) ?? []).filter(
    (timestamp) => timestamp > windowStart && timestamp <= now,
  );

  const allowed = timestamps.length < limit;
  if (allowed) {
    timestamps.push(now);
  }

  if (timestamps.length === 0) {
    buckets.delete(key);
  } else {
    buckets.set(key, timestamps);
  }

  const oldest = timestamps[0] ?? now;
  const newest = timestamps[timestamps.length - 1] ?? now;

  return {
    allowed,
    limit,
    remaining: Math.max(limit - timestamps.length, 0),
    resetAt: (allowed ? newest : oldest) + windowMs,
  };
}

/** Test helper. */
export function clearMemoryRateLimits(): void {
  buckets.clear();
}

export type DbRateLimitOptions = {
  bucket: string;
  windowSeconds: number;
  limit: number;
};

export type DbRateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: string;
};

/**
 * Atomic increment-and-check backed by Postgres (`rate_limit_hit`). Pass a
 * service-role Supabase client; anon/authenticated cannot execute the RPC.
 */
export async function hitDbRateLimit(
  client: SupabaseClient,
  options: DbRateLimitOptions,
): Promise<DbRateLimitResult> {
  const { bucket, windowSeconds, limit } = options;
  if (!bucket || bucket.length > 200 || windowSeconds <= 0 || limit <= 0) {
    throw new Error("Invalid rate-limit parameters");
  }

  const { data, error } = await client.rpc("rate_limit_hit", {
    p_bucket: bucket,
    p_window_seconds: windowSeconds,
    p_limit: limit,
  });
  if (error) {
    throw new Error(`rate_limit_hit failed: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== "boolean") {
    throw new Error("rate_limit_hit returned no result row");
  }

  return {
    allowed: row.allowed,
    remaining: Number(row.remaining ?? 0),
    resetAt: String(row.reset_at),
  };
}
