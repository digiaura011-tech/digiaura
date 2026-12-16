import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkMemoryRateLimit,
  clearMemoryRateLimits,
  hitDbRateLimit,
} from "@/lib/rate-limit";

describe("checkMemoryRateLimit (in-memory sliding window)", () => {
  beforeEach(() => {
    clearMemoryRateLimits();
  });

  it("allows up to the limit inside the window then blocks", () => {
    const opts = { limit: 3, windowMs: 60_000, now: 1_000_000 };
    const first = checkMemoryRateLimit("ip:1.2.3.4", opts);
    const second = checkMemoryRateLimit("ip:1.2.3.4", opts);
    const third = checkMemoryRateLimit("ip:1.2.3.4", opts);
    const fourth = checkMemoryRateLimit("ip:1.2.3.4", opts);

    expect(first).toMatchObject({ allowed: true, limit: 3, remaining: 2 });
    expect(second).toMatchObject({ allowed: true, remaining: 1 });
    expect(third).toMatchObject({ allowed: true, remaining: 0 });
    expect(fourth).toMatchObject({ allowed: false, remaining: 0 });
    expect(fourth.resetAt).toBe(1_000_000 + 60_000);
  });

  it("resets as the window slides past old attempts", () => {
    const opts = { limit: 2, windowMs: 10_000 };
    expect(checkMemoryRateLimit("k", { ...opts, now: 1_000 }).allowed).toBe(true);
    expect(checkMemoryRateLimit("k", { ...opts, now: 5_000 }).allowed).toBe(true);
    expect(checkMemoryRateLimit("k", { ...opts, now: 9_000 }).allowed).toBe(false);
    // First attempt (at 1_000) expired; second (at 5_000) is still inside window.
    expect(checkMemoryRateLimit("k", { ...opts, now: 11_000 }).allowed).toBe(true);
    // Both 5_000 and 11_000 are within 11_001..21_001 -> blocked at 13_000?
    expect(checkMemoryRateLimit("k", { ...opts, now: 13_000 }).allowed).toBe(false);
    // 5_000 expired by 15_001; 11_000 remains inside window -> allowed once.
    expect(checkMemoryRateLimit("k", { ...opts, now: 15_001 }).allowed).toBe(true);
  });

  it("keeps separate keys independent", () => {
    const opts = { limit: 1, windowMs: 60_000, now: 500 };
    expect(checkMemoryRateLimit("a", opts).allowed).toBe(true);
    expect(checkMemoryRateLimit("b", opts).allowed).toBe(true);
    expect(checkMemoryRateLimit("a", opts).allowed).toBe(false);
  });

  it("rejects invalid parameters", () => {
    expect(() => checkMemoryRateLimit("", { limit: 1, windowMs: 1000 })).toThrow();
    expect(() => checkMemoryRateLimit("k", { limit: 0, windowMs: 1000 })).toThrow();
    expect(() => checkMemoryRateLimit("k", { limit: 1, windowMs: 0 })).toThrow();
  });
});

describe("hitDbRateLimit (atomic DB RPC)", () => {
  it("calls rate_limit_hit with the expected parameters and maps the row", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ allowed: false, remaining: 0, reset_at: "2026-12-17T00:01:00+00:00" }],
      error: null,
    });
    const client = { rpc } as unknown as SupabaseClient;

    const result = await hitDbRateLimit(client, {
      bucket: "otp:request:ip:1.2.3.4",
      windowSeconds: 600,
      limit: 5,
    });

    expect(rpc).toHaveBeenCalledWith("rate_limit_hit", {
      p_bucket: "otp:request:ip:1.2.3.4",
      p_window_seconds: 600,
      p_limit: 5,
    });
    expect(result).toEqual({
      allowed: false,
      remaining: 0,
      resetAt: "2026-12-17T00:01:00+00:00",
    });
  });

  it("throws when the RPC returns an error", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "permission denied for function rate_limit_hit" },
    });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(
      hitDbRateLimit(client, { bucket: "b", windowSeconds: 60, limit: 1 }),
    ).rejects.toThrow(/rate_limit_hit failed/);
  });

  it("throws when the RPC returns no row or invalid parameters are passed", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(
      hitDbRateLimit(client, { bucket: "b", windowSeconds: 60, limit: 1 }),
    ).rejects.toThrow(/no result row/);

    const fresh = { rpc: vi.fn() } as unknown as SupabaseClient;
    await expect(
      hitDbRateLimit(fresh, { bucket: "", windowSeconds: 60, limit: 1 }),
    ).rejects.toThrow(/Invalid rate-limit parameters/);
    expect(fresh.rpc).not.toHaveBeenCalled();
  });
});
