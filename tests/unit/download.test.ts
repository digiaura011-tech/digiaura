import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DOWNLOAD_MAX_COUNT,
  DOWNLOAD_STATUS,
  DOWNLOAD_TOKEN_TTL_DAYS,
  downloadTokenExpiry,
  hashDownloadToken,
  isDownloadTokenExpired,
  issueDownloadToken,
  mintDownloadToken,
  requestDownloadCore,
  revokeDownloadToken,
  verifyDownloadToken,
} from "@/lib/download";

const ORDER_ID = "11111111-2222-4333-8444-555555555555";
const PRODUCT_ID = "22222222-3333-4444-9555-666666666666";
const USER_ID = "33333333-4444-5555-a666-777777777777";

type Row = Record<string, unknown>;

type FakeOptions = {
  order?: Row | null;
  product?: Row | null;
  updateError?: { message: string } | null;
  updateData?: Row[] | null;
  signedError?: { message: string } | null;
  signedUrl?: string | null;
};

/**
 * Minimal Supabase stub: `from().select().eq().maybeSingle()` reads, and
 * `from().update().eq().eq().select()` writes (thenable), plus the Storage
 * signed-URL call. Enough for `requestDownloadCore` / `issueDownloadToken`.
 */
function fakeClient(options: FakeOptions = {}) {
  const updates: Array<{ table: string; payload: Row }> = [];

  const writeResult = () => ({
    data: options.updateData === undefined ? [{ id: ORDER_ID }] : options.updateData,
    error: options.updateError ?? null,
  });

  const client = {
    from(table: string) {
      return {
        select() {
          const read: Record<string, unknown> = {
            eq() {
              return read;
            },
            async maybeSingle() {
              if (table === "orders") return { data: options.order ?? null, error: null };
              return { data: options.product ?? null, error: null };
            },
          };
          return read;
        },
        update(payload: Row) {
          updates.push({ table, payload });
          const write: Record<string, unknown> = {
            eq() {
              return write;
            },
            select() {
              return {
                ...writeResult(),
                eq() {
                  return this;
                },
                then(resolve: (value: unknown) => void) {
                  resolve(writeResult());
                },
              };
            },
            then(resolve: (value: unknown) => void) {
              resolve(writeResult());
            },
          };
          return write;
        },
      };
    },
    storage: {
      from(bucket: string) {
        expect(bucket).toBe("products");
        return {
          async createSignedUrl() {
            if (options.signedError) return { data: null, error: options.signedError };
            return {
              data: { signedUrl: options.signedUrl ?? "https://storage.test/signed?token=x" },
              error: null,
            };
          },
        };
      },
    },
  };

  return { client: client as unknown as SupabaseClient, updates };
}

function approvedOrder(overrides: Row = {}): Row {
  return {
    id: ORDER_ID,
    user_id: USER_ID,
    product_id: PRODUCT_ID,
    status: "approved",
    download_token_hash: null,
    download_token_expires_at: null,
    download_count: 0,
    ...overrides,
  };
}

describe("download token helpers (FR-9.1/9.4, T5.4)", () => {
  it("mints a URL-safe 256-bit token whose hash is stable and SHA-256 sized", () => {
    const first = mintDownloadToken();
    const second = mintDownloadToken();

    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDownloadToken(first.token)).toBe(first.hash);
    expect(hashDownloadToken(first.token)).not.toBe(hashDownloadToken(second.token));
  });

  it("verifies only the exact raw token (constant-time digest compare)", () => {
    const { token, hash } = mintDownloadToken();

    expect(verifyDownloadToken(hash, token)).toBe(true);
    expect(verifyDownloadToken(hash, `${token}x`)).toBe(false);
    expect(verifyDownloadToken(hash, token.slice(0, -1))).toBe(false);
    expect(verifyDownloadToken(hash, "")).toBe(false);
    expect(verifyDownloadToken(null, token)).toBe(false);
    expect(verifyDownloadToken(undefined, token)).toBe(false);
    expect(verifyDownloadToken("", token)).toBe(false);
    // A foreign digest of the same length must not compare equal.
    expect(verifyDownloadToken(hashDownloadToken("other"), token)).toBe(false);
  });

  it("expires exactly 90 days after minting and treats missing values as expired", () => {
    const now = new Date("2026-12-19T10:00:00.000Z");
    const expiry = downloadTokenExpiry(now);

    expect(expiry).toBe("2027-03-19T10:00:00.000Z");
    expect(DOWNLOAD_TOKEN_TTL_DAYS).toBe(90);

    expect(isDownloadTokenExpired(expiry, now)).toBe(false);
    expect(isDownloadTokenExpired(expiry, new Date("2027-03-19T10:00:01.000Z"))).toBe(true);
    expect(isDownloadTokenExpired("2027-03-19T09:59:59.000Z", now)).toBe(false);
    expect(isDownloadTokenExpired(null, now)).toBe(true);
    expect(isDownloadTokenExpired("", now)).toBe(true);
    expect(isDownloadTokenExpired("not-a-date", now)).toBe(true);
  });

  it("maps every failure reason to an HTTP status (route contract)", () => {
    expect(DOWNLOAD_STATUS.not_found).toBe(404);
    expect(DOWNLOAD_STATUS.unauthorized).toBe(401);
    expect(DOWNLOAD_STATUS.forbidden).toBe(403);
    expect(DOWNLOAD_STATUS.not_approved).toBe(403);
    expect(DOWNLOAD_STATUS.token_revoked).toBe(403);
    expect(DOWNLOAD_STATUS.token_expired).toBe(410);
    expect(DOWNLOAD_STATUS.download_limit).toBe(410);
    expect(DOWNLOAD_STATUS.no_file).toBe(404);
    expect(DOWNLOAD_STATUS.signed_url_failed).toBe(502);
  });
});

describe("requestDownloadCore (FR-9, T5.4)", () => {
  it("rejects a malformed order id without touching the database", async () => {
    const { client } = fakeClient();
    expect(await requestDownloadCore({ admin: client, orderId: "nope" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(
      await requestDownloadCore({ admin: client, orderId: "00000000-0000-0000-0000-000000000000" }),
    ).toEqual({ ok: false, reason: "not_found" });
  });

  it("returns not_found for an unknown order (identity present)", async () => {
    const { client } = fakeClient({ order: null });
    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, userId: USER_ID }),
    ).toEqual({ ok: false, reason: "not_found" });
    // With a token the lookup happens too — the id simply does not exist.
    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, token: "any-token" }),
    ).toEqual({ ok: false, reason: "not_found" });
  });

  it("requires a session or a token (401 / 403)", async () => {
    const { client } = fakeClient({ order: approvedOrder() });

    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, userId: null }),
    ).toEqual({ ok: false, reason: "unauthorized" });

    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, userId: "other-user" }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("delivers to the owning session and records the audit fields", async () => {
    const { client, updates } = fakeClient({
      order: approvedOrder(),
      product: { file_path: "bundle/file.zip", file_name: "file.zip" },
      signedUrl: "https://storage.test/signed?token=abc",
    });

    const result = await requestDownloadCore({
      admin: client,
      orderId: ORDER_ID,
      userId: USER_ID,
      now: new Date("2026-12-19T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: true,
      url: "https://storage.test/signed?token=abc",
      orderId: ORDER_ID,
      fileName: "file.zip",
    });
    const audit = updates.find((entry) => entry.table === "orders" && "download_count" in entry.payload);
    expect(audit?.payload).toMatchObject({
      download_count: 1,
      last_downloaded_at: "2026-12-19T12:00:00.000Z",
    });
  });

  it("never delivers a non-approved order", async () => {
    const { client } = fakeClient({ order: approvedOrder({ status: "pending" }) });
    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, userId: USER_ID }),
    ).toEqual({ ok: false, reason: "not_approved" });

    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, token: "anything" }),
    ).toEqual({ ok: false, reason: "token_revoked" });
  });

  it("accepts a valid token, rejects tampering, and honours revocation", async () => {
    const { token } = mintDownloadToken();
    const { client } = fakeClient({
      order: approvedOrder({
        download_token_hash: hashDownloadToken(token),
        download_token_expires_at: downloadTokenExpiry(new Date()),
      }),
      product: { file_path: "bundle/file.zip", file_name: "file.zip" },
    });

    expect(await requestDownloadCore({ admin: client, orderId: ORDER_ID, token })).toMatchObject({
      ok: true,
    });
    expect(
      await requestDownloadCore({ admin: client, orderId: ORDER_ID, token: `${token}x` }),
    ).toEqual({ ok: false, reason: "forbidden" });

    // Revoked: hash cleared (FR-9.3).
    const revoked = fakeClient({ order: approvedOrder({ download_token_hash: null }) });
    expect(
      await requestDownloadCore({ admin: revoked.client, orderId: ORDER_ID, token }),
    ).toEqual({ ok: false, reason: "token_revoked" });
  });

  it("treats an expired token as gone (410) and enforces the 50-download cap", async () => {
    const { token } = mintDownloadToken();
    const hash = hashDownloadToken(token);

    const expired = fakeClient({
      order: approvedOrder({
        download_token_hash: hash,
        download_token_expires_at: "2026-01-01T00:00:00.000Z",
      }),
      product: { file_path: "bundle/file.zip" },
    });
    expect(
      await requestDownloadCore({ admin: expired.client, orderId: ORDER_ID, token }),
    ).toEqual({ ok: false, reason: "token_expired" });

    const capped = fakeClient({
      order: approvedOrder({
        download_token_hash: hash,
        download_token_expires_at: downloadTokenExpiry(new Date()),
        download_count: DOWNLOAD_MAX_COUNT,
      }),
      product: { file_path: "bundle/file.zip" },
    });
    expect(
      await requestDownloadCore({ admin: capped.client, orderId: ORDER_ID, token }),
    ).toEqual({ ok: false, reason: "download_limit" });
    expect(DOWNLOAD_MAX_COUNT).toBe(50);
  });

  it("fails cleanly when the product has no file or Storage refuses", async () => {
    const noFile = fakeClient({ order: approvedOrder(), product: { file_path: null } });
    expect(
      await requestDownloadCore({ admin: noFile.client, orderId: ORDER_ID, userId: USER_ID }),
    ).toEqual({ ok: false, reason: "no_file" });

    const signed = fakeClient({
      order: approvedOrder(),
      product: { file_path: "bundle/file.zip" },
      signedError: { message: "object not found" },
    });
    expect(
      await requestDownloadCore({ admin: signed.client, orderId: ORDER_ID, userId: USER_ID }),
    ).toEqual({ ok: false, reason: "signed_url_failed" });
  });
});

describe("issueDownloadToken / revokeDownloadToken (FR-9.1/9.3)", () => {
  it("mints and stores only the hash for an approved order", async () => {
    const { client, updates } = fakeClient({
      order: { id: ORDER_ID, status: "approved" },
      updateData: [{ id: ORDER_ID }],
    });

    const issued = await issueDownloadToken({
      admin: client,
      orderId: ORDER_ID,
      now: new Date("2026-12-19T00:00:00.000Z"),
    });

    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.expiresAt).toBe("2027-03-19T00:00:00.000Z");

    const stored = updates.find((entry) => "download_token_hash" in entry.payload);
    expect(stored?.payload.download_token_hash).toBe(hashDownloadToken(issued.token));
    expect(stored?.payload).not.toHaveProperty("download_token");
    expect(verifyDownloadToken(String(stored?.payload.download_token_hash), issued.token)).toBe(
      true,
    );
  });

  it("refuses to mint for a non-approved or unknown order", async () => {
    const pending = fakeClient({ order: { id: ORDER_ID, status: "pending" } });
    expect(await issueDownloadToken({ admin: pending.client, orderId: ORDER_ID })).toEqual({
      ok: false,
      reason: "not_approved",
    });

    const missing = fakeClient({ order: null });
    expect(await issueDownloadToken({ admin: missing.client, orderId: ORDER_ID })).toEqual({
      ok: false,
      reason: "not_found",
    });

    const badId = fakeClient();
    expect(await issueDownloadToken({ admin: badId.client, orderId: "nope" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("revocation clears the hash and the expiry together", async () => {
    const { client, updates } = fakeClient({ updateData: [{ id: ORDER_ID }] });
    await revokeDownloadToken({ admin: client, orderId: ORDER_ID });

    const stored = updates.find((entry) => "download_token_hash" in entry.payload);
    expect(stored?.payload).toEqual({
      download_token_hash: null,
      download_token_expires_at: null,
    });
  });
});
