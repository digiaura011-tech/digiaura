/**
 * tests/integration/checkout.ts — M3 checkout integration suite (T3.2, T3.5–T3.13).
 *
 * Runs under tsx against a migrated local Supabase instance (CI smoke job) or
 * another explicitly allowed non-production target:
 *   NEXT_PUBLIC_SUPABASE_URL / API_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY / PUBLISHABLE_KEY / ANON_KEY
 *   SUPABASE_SERVICE_ROLE_KEY / SECRET_KEY / SERVICE_ROLE_KEY
 *
 * Exercises the real service-role core modules with the real database and
 * Storage: startOrder create/reuse + rate limits, OTP request/verify limits,
 * signed upload minting + direct upload + bucket limits (AC-17a), submit happy
 * path + EXIF strip + account creation, bad magic bytes deletion, double-submit
 * (AC-17d), duplicate transaction rollback, admin-email block, Turnstile fail,
 * existing-account silent sign-in, and the hourly maintenance job.
 *
 * All test rows use the PREFIX email/name namespace and are cleaned up in a
 * finally block.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import {
  runHourlyMaintenance,
  DELIVERY_MAX_ATTEMPTS,
} from "@/lib/cron/hourly";
import {
  MAX_PROOF_BYTES,
  PROOF_CONTENT_TYPE,
  proofObjectPath,
} from "@/lib/checkout/image";
import {
  mintProofUploadUrlCore,
  requestCheckoutOtpCore,
  startOrderCore,
  submitCheckoutCore,
} from "@/lib/checkout/service";
import type { EmailPayload, EmailSender } from "@/lib/email/hooks";
import { hashOtpCode, OTP_MAX_ATTEMPTS } from "@/lib/otp";
import { changePasswordCore } from "@/lib/auth/password";
import {
  DOWNLOAD_MAX_COUNT,
  downloadTokenExpiry,
  hashDownloadToken,
  issueDownloadToken,
  mintDownloadToken,
  requestDownloadCore,
  revokeDownloadToken,
} from "@/lib/download";

function loadDotEnvLocal(): void {
  const file = path.join(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

loadDotEnvLocal();

function cleanEnvValue(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  let trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireValue(name: string, candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const cleaned = cleanEnvValue(candidate);
    if (cleaned) return cleaned;
  }
  throw new Error(`Missing ${name}`);
}

const url = requireValue("Supabase URL", [
  process.env.SUPABASE_TEST_URL,
  process.env.API_URL,
  process.env.NEXT_PUBLIC_SUPABASE_URL,
]);
const anonKey = requireValue("Supabase anon/publishable key", [
  process.env.SUPABASE_TEST_ANON_KEY,
  process.env.ANON_KEY,
  process.env.PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
]);
const serviceKey = requireValue("Supabase service/secret key", [
  process.env.SUPABASE_TEST_SERVICE_KEY,
  process.env.SERVICE_ROLE_KEY,
  process.env.SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
]);

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url);
if (!isLocal && process.env.CHECKOUT_TEST_ALLOW_REMOTE !== "true") {
  console.error(`[checkout-test] Refusing to run against a remote project (${url}).`);
  process.exit(1);
}

const COOKIE_SECRET =
  cleanEnvValue(process.env.COOKIE_SECRET) ?? "checkout-test-cookie-secret-0123456789abcdef";
const OTP_SECRET =
  cleanEnvValue(process.env.OTP_HMAC_SECRET) ?? "checkout-test-otp-secret-0123456789abcdefgh";
const TURNSTILE_SECRET = "checkout-test-turnstile-secret";

const baseAuth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const service: SupabaseClient = createClient(url, serviceKey, { auth: { ...baseAuth } });
const anon: SupabaseClient = createClient(url, anonKey, { auth: { ...baseAuth } });

type QueryError = { message: string; code?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ok(label: string, query: PromiseLike<{ data: any; error: QueryError | null }>): Promise<any> {
  const result = await query;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.data === null || result.data === undefined) {
    throw new Error(`${label}: no data returned`);
  }
  return result.data;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`);
  }
}

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${name}: ${message}`);
    console.log(`  FAIL  ${name}\n        ${message}`);
  }
}

const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const PREFIX = "chk-test-";
const ADMIN_OTHER = `${PREFIX}admin-${suffix}@example.test`;
const TEST_PHONE = "+1 555 010 1234";

let ipCounter = 0;
function uniqueIp(label: string): string {
  ipCounter += 1;
  const hash = [...label].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 200, 7);
  return `10.${hash}.${(ipCounter % 250) + 1}.${(Math.floor(ipCounter / 250) % 250) + 1}`;
}

const tracked = {
  orderIds: new Set<string>(),
  userIds: new Set<string>(),
  paymentMethodIds: new Set<string>(),
  storagePaths: new Set<string>(),
};

function trackOrder(id: string): string {
  tracked.orderIds.add(id);
  return id;
}

const turnstileOk = (async () =>
  new Response(JSON.stringify({ success: true }), { status: 200 })) as typeof fetch;
const turnstileFail = (async () =>
  new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), {
    status: 200,
  })) as typeof fetch;

function makeSender(): { sent: EmailPayload[]; sender: EmailSender } {
  const sent: EmailPayload[] = [];
  const sender: EmailSender = async (payload) => {
    sent.push(payload);
    return { ok: true };
  };
  return { sent, sender };
}

const okSender: EmailSender = async () => ({ ok: true });

function otpCodeFrom(sent: EmailPayload[], orderId: string): string {
  for (let i = sent.length - 1; i >= 0; i -= 1) {
    const payload = sent[i];
    if (payload.kind === "E0" && payload.orderId === orderId) return payload.code;
  }
  throw new Error(`No E0 email captured for order ${orderId}`);
}

async function makePng(seed = 1): Promise<Buffer> {
  return sharp({
    create: {
      width: 12,
      height: 12,
      channels: 3,
      background: { r: (seed * 40) % 255, g: 120, b: 200 },
    },
  })
    .png()
    .toBuffer();
}

async function makeJpegWithExif(): Promise<Buffer> {
  return sharp({
    create: { width: 20, height: 20, channels: 3, background: { r: 200, g: 80, b: 40 } },
  })
    .jpeg()
    .withExif({ IFD0: { Copyright: "DG AURA CHECKOUT TEST", Artist: "Checkout Test" } })
    .toBuffer();
}

type ProductRow = {
  id: string;
  slug: string;
  title: string;
  price_usd: number;
};

async function createStartedOrder(params: {
  previousCookie?: string | null;
  userId?: string | null;
  ip?: string;
  slug?: string;
}) {
  const result = await startOrderCore(service, {
    slug: params.slug ?? product.slug,
    sessionCookie: params.previousCookie ?? null,
    userId: params.userId ?? null,
    ip: params.ip ?? uniqueIp("start"),
    cookieSecret: COOKIE_SECRET,
  });
  if (!result.ok) throw new Error(`startOrderCore failed: ${result.code} ${result.message}`);
  trackOrder(result.orderId);
  return result;
}

async function uploadProofViaSignedUrl(params: {
  orderId: string;
  cookie: string | null;
  ext: "jpg" | "png" | "webp";
  bytes: Buffer;
  userId?: string | null;
}): Promise<string> {
  const minted = await mintProofUploadUrlCore(service, {
    orderId: params.orderId,
    ext: params.ext,
    sessionCookie: params.cookie,
    userId: params.userId ?? null,
    cookieSecret: COOKIE_SECRET,
  });
  if (!minted.ok) throw new Error(`mintProofUploadUrlCore failed: ${minted.message}`);
  const uploaded = await anon.storage
    .from("payment-proofs")
    .uploadToSignedUrl(minted.path, minted.token, params.bytes, {
      contentType: PROOF_CONTENT_TYPE[params.ext],
    });
  if (uploaded.error) throw new Error(`uploadToSignedUrl failed: ${uploaded.error.message}`);
  tracked.storagePaths.add(minted.path);
  return minted.path;
}

async function storageObjectExists(pathValue: string): Promise<boolean> {
  const downloaded = await service.storage.from("payment-proofs").download(pathValue);
  return !downloaded.error && Boolean(downloaded.data);
}

let product: ProductRow;
let paymentMethodId: string;
let paymentMethodName: string;
let txCounter = 0;

function nextTxnId(): string {
  txCounter += 1;
  return `CHK-TXN-${suffix}-${txCounter}`;
}

async function housekeeping(): Promise<void> {
  await service.from("rate_limits").delete().like("bucket", "checkout:%");
  await service.from("rate_limits").delete().like("bucket", "otp:%");
  await service.from("orders").delete().like("email", `${PREFIX}%`);
  await service.from("payment_methods").delete().like("name", `${PREFIX}%`);
  for (let page = 1; page <= 20; page += 1) {
    const listed = await service.auth.admin.listUsers({ page, perPage: 1000 });
    if (listed.error) break;
    const users = listed.data.users ?? [];
    for (const user of users) {
      if ((user.email ?? "").startsWith(PREFIX)) {
        await service.auth.admin.deleteUser(user.id);
      }
    }
    if (users.length < 1000) break;
  }
}

async function cleanup(): Promise<void> {
  const paths = new Set<string>(tracked.storagePaths);
  for (const orderId of tracked.orderIds) {
    try {
      const listed = await service.storage.from("payment-proofs").list(orderId, { limit: 100 });
      for (const entry of listed.data ?? []) {
        if (entry.name) paths.add(`${orderId}/${entry.name}`);
      }
    } catch {
      // ignore
    }
  }
  if (paths.size > 0) {
    await service.storage.from("payment-proofs").remove([...paths]);
  }
  if (tracked.orderIds.size > 0) {
    await service.from("orders").delete().in("id", [...tracked.orderIds]);
  }
  await service.from("orders").delete().like("email", `${PREFIX}%`);
  if (tracked.paymentMethodIds.size > 0) {
    await service.from("payment_methods").delete().in("id", [...tracked.paymentMethodIds]);
  }
  await service.from("payment_methods").delete().like("name", `${PREFIX}%`);
  await service.from("rate_limits").delete().like("bucket", "checkout:%");
  await service.from("rate_limits").delete().like("bucket", "otp:%");
  for (const userId of tracked.userIds) {
    try {
      await service.auth.admin.deleteUser(userId);
    } catch {
      // already removed
    }
  }
  for (let page = 1; page <= 20; page += 1) {
    const listed = await service.auth.admin.listUsers({ page, perPage: 1000 });
    if (listed.error) break;
    const users = listed.data.users ?? [];
    for (const user of users) {
      if ((user.email ?? "").startsWith(PREFIX)) {
        await service.auth.admin.deleteUser(user.id);
      }
    }
    if (users.length < 1000) break;
  }
}

async function main(): Promise<void> {
  console.log(`[checkout-test] target=${url} run=${suffix}`);

  const productResult = await service
    .from("products_public")
    .select("id, slug, title, price_usd")
    .eq("slug", "digital-business-starter-bundle")
    .maybeSingle<{ id: string; slug: string; title: string; price_usd: number | string }>();
  if (productResult.error || !productResult.data) {
    throw new Error(
      `Database not ready or seed missing (apply migrations 0001-0006 first): ${productResult.error?.message ?? "no product"}`,
    );
  }
  product = { ...productResult.data, price_usd: Number(productResult.data.price_usd) };

  await housekeeping();

  const method = await ok(
    "insert test payment method",
    service
      .from("payment_methods")
      .insert({
        name: `${PREFIX}Bank Transfer ${suffix}`,
        instructions:
          "Account title: DG AURA Test\nIBAN: GB33 BUKB 2020 1555 5555 55\nBank: Test Bank",
        sort_order: 999,
        active: true,
      })
      .select("id, name")
      .single(),
  );
  paymentMethodId = method.id;
  paymentMethodName = method.name;
  tracked.paymentMethodIds.add(paymentMethodId);

  // ══════════════════════════════════════════════════════════════════════════
  // 1. startOrder: create / reuse / snapshot / rate limits
  // ══════════════════════════════════════════════════════════════════════════
  await test("startOrder creates awaiting_payment order with server-side price snapshot and reuses it", async () => {
    const ip = uniqueIp("reuse");
    const first = await createStartedOrder({ ip });
    assert(first.reused === false, "first call should create a new order");
    assertEqual(first.amountUsd, product.price_usd, "snapshot amount matches products_public");
    assertEqual(first.productTitle, product.title, "snapshot title");
    assert(/^DGA-\d{4}-\d{5,}$/.test(first.orderNo), `order_no format: ${first.orderNo}`);

    const row = await ok(
      "load pre-created order",
      service
        .from("orders")
        .select("id, status, user_id, full_name, email, phone, amount_usd, product_title, product_id")
        .eq("id", first.orderId)
        .single(),
    );
    assertEqual(row.status, "awaiting_payment", "order starts awaiting_payment");
    assertEqual(row.user_id, null, "guest order has user_id null");
    assertEqual(row.full_name, null, "guest order full_name null");
    assertEqual(row.email, null, "guest order email null");
    assertEqual(row.phone, null, "guest order phone null");
    assertEqual(Number(row.amount_usd), product.price_usd, "order amount_usd snapshot");
    assertEqual(row.product_title, product.title, "order product_title snapshot");
    assertEqual(row.product_id, product.id, "order product_id");

    const second = await createStartedOrder({ previousCookie: first.cookieValue, ip });
    assert(second.reused === true, "second call with same cookie reuses order");
    assertEqual(second.orderId, first.orderId, "same order id");
    assertEqual(second.orderNo, first.orderNo, "same order_no");

    // Per-sid limit: 5 start calls per minute (we already made 2 on this sid).
    const third = await createStartedOrder({ previousCookie: first.cookieValue, ip });
    assert(third.reused === true, "third call reused");
    const fourth = await createStartedOrder({ previousCookie: first.cookieValue, ip });
    assert(fourth.reused === true, "fourth call reused");
    const fifth = await createStartedOrder({ previousCookie: first.cookieValue, ip });
    assert(fifth.reused === true, "fifth call reused");

    const sixth = await startOrderCore(service, {
      slug: product.slug,
      sessionCookie: first.cookieValue,
      userId: null,
      ip,
      cookieSecret: COOKIE_SECRET,
    });
    assert(sixth.ok === false && sixth.code === "rate_limited", "6th call on same sid is rate-limited");

    // A different browser (new sid) on the same IP creates its own order.
    const other = await createStartedOrder({ previousCookie: null, ip });
    assert(other.reused === false, "new browser creates a new order");
    assert(other.orderId !== first.orderId, "different order id");
  });

  await test("startOrder per-IP limit (10/min) and unknown product returns not_found without writes", async () => {
    const ip = uniqueIp("ipstart");
    for (let i = 0; i < 10; i += 1) {
      const result = await createStartedOrder({ previousCookie: null, ip });
      assert(result.reused === false, `call ${i + 1} creates an order`);
    }
    const blocked = await startOrderCore(service, {
      slug: product.slug,
      sessionCookie: null,
      userId: null,
      ip,
      cookieSecret: COOKIE_SECRET,
    });
    assert(blocked.ok === false && blocked.code === "rate_limited", "11th call from same IP is rate-limited");

    const before = await service.from("orders").select("id").eq("status", "awaiting_payment");
    const notFound = await startOrderCore(service, {
      slug: `no-such-product-${suffix}`,
      sessionCookie: null,
      userId: null,
      ip: uniqueIp("notfound"),
      cookieSecret: COOKIE_SECRET,
    });
    assert(notFound.ok === false && notFound.code === "not_found", "unknown product is not_found");
    const after = await service.from("orders").select("id").eq("status", "awaiting_payment");
    assertEqual((after.data ?? []).length, (before.data ?? []).length, "no order created for unknown product");
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 2. OTP request + verify
  // ══════════════════════════════════════════════════════════════════════════
  await test("OTP request: keyed hash stored, E0 hook sent, per-email limit 3/10min, per-IP limit 10/10min, global cap", async () => {
    const order = await createStartedOrder({});
    const { sent, sender } = makeSender();

    const email = `${PREFIX}otp-limit-${suffix}@example.test`;
    const first = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Limit", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("otp-email"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(first.ok === true, `first OTP request succeeds (${first.ok ? "" : first.message})`);
    const code = otpCodeFrom(sent, order.orderId);
    assert(/^\d{6}$/.test(code), "E0 payload carries a 6-digit code");

    const row = await ok(
      "load otp row",
      service
        .from("otp_codes")
        .select("email, order_id, code_hash, attempts, expires_at")
        .eq("order_id", order.orderId)
        .single(),
    );
    assertEqual(row.email, email.toLowerCase(), "otp email normalized");
    assertEqual(row.attempts, 0, "attempts start at 0");
    assertEqual(
      row.code_hash,
      hashOtpCode({ code, orderId: order.orderId, email, secret: OTP_SECRET }),
      "stored hash is the keyed HMAC over order:email:code",
    );
    const ttlMs = Date.parse(row.expires_at) - Date.now();
    assert(ttlMs > 9 * 60 * 1000 && ttlMs <= 10 * 60 * 1000 + 5000, `OTP TTL ~10 minutes (${ttlMs}ms)`);

    const second = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Limit", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("otp-email"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(second.ok === true, "2nd request same email allowed");
    const third = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Limit", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("otp-email"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(third.ok === true, "3rd request same email allowed");
    const fourth = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Limit", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("otp-email"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(fourth.ok === false && fourth.code === "rate_limited", "4th request same email within 10 min blocked");

    // Per-IP limit: 10 requests per IP per 10 minutes across different emails.
    const ipOrder = await createStartedOrder({});
    const sharedIp = uniqueIp("otp-ip");
    for (let i = 0; i < 10; i += 1) {
      const result = await requestCheckoutOtpCore(service, {
        rawInput: {
          fullName: "OTP IP",
          email: `${PREFIX}otp-ip-${suffix}-${i}@example.test`,
          phone: TEST_PHONE,
        },
        orderId: ipOrder.orderId,
        sessionCookie: ipOrder.cookieValue,
        userId: null,
        ip: sharedIp,
        cookieSecret: COOKIE_SECRET,
        otpSecret: OTP_SECRET,
        adminEmails: ADMIN_OTHER,
        sendEmail: sender,
      });
      assert(result.ok === true, `IP request ${i + 1} allowed (${result.ok ? "" : result.message})`);
    }
    const ipBlocked = await requestCheckoutOtpCore(service, {
      rawInput: {
        fullName: "OTP IP",
        email: `${PREFIX}otp-ip-${suffix}-11@example.test`,
        phone: TEST_PHONE,
      },
      orderId: ipOrder.orderId,
      sessionCookie: ipOrder.cookieValue,
      userId: null,
      ip: sharedIp,
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(ipBlocked.ok === false && ipBlocked.code === "rate_limited", "11th request from same IP blocked");

    // Global daily cap (injected small cap relative to the current day counter).
    const globalRow = await service
      .from("rate_limits")
      .select("count")
      .eq("bucket", "otp:global:day")
      .order("window_start", { ascending: false })
      .limit(1)
      .maybeSingle<{ count: number }>();
    const cap = Number(globalRow.data?.count ?? 0) + 2;
    const globalOrder = await createStartedOrder({});
    for (let i = 0; i < 2; i += 1) {
      const allowed = await requestCheckoutOtpCore(service, {
        rawInput: {
          fullName: "OTP Global",
          email: `${PREFIX}otp-global-${suffix}-${i}@example.test`,
          phone: TEST_PHONE,
        },
        orderId: globalOrder.orderId,
        sessionCookie: globalOrder.cookieValue,
        userId: null,
        ip: uniqueIp(`otp-global-${i}`),
        cookieSecret: COOKIE_SECRET,
        otpSecret: OTP_SECRET,
        adminEmails: ADMIN_OTHER,
        sendEmail: sender,
        globalCap: cap,
      });
      assert(allowed.ok === true, `global request ${i + 1} allowed`);
    }
    const overCap = await requestCheckoutOtpCore(service, {
      rawInput: {
        fullName: "OTP Global",
        email: `${PREFIX}otp-global-${suffix}-2@example.test`,
        phone: TEST_PHONE,
      },
      orderId: globalOrder.orderId,
      sessionCookie: globalOrder.cookieValue,
      userId: null,
      ip: uniqueIp("otp-global-2"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
      globalCap: cap,
    });
    assert(overCap.ok === false && overCap.code === "global_cap", "request over global daily cap blocked");

    // Wrong session cookie is rejected.
    const badCookie = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Bad", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: "tampered.cookie",
      userId: null,
      ip: uniqueIp("otp-bad"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(badCookie.ok === false && badCookie.code === "expired", "tampered cookie rejected");
  });

  await test("OTP verify: attempt increment, 5-attempt cap, single-use, expiry, email binding", async () => {
    const { sent, sender } = makeSender();

    // Wrong code increments attempts; correct code then succeeds once.
    const orderA = await createStartedOrder({});
    const emailA = `${PREFIX}otp-verify-a-${suffix}@example.test`;
    const reqA = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Verify", email: emailA, phone: TEST_PHONE },
      orderId: orderA.orderId,
      sessionCookie: orderA.cookieValue,
      userId: null,
      ip: uniqueIp("verify-a"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(reqA.ok, "OTP requested");
    const codeA = otpCodeFrom(sent, orderA.orderId);
    const wrongA = codeA === "000000" ? "000001" : "000000";

    const wrong = await submitOtpOnly(orderA.orderId, emailA, wrongA);
    assert(wrong.ok === false && wrong.code === "invalid", "wrong code rejected");
    const afterWrong = await ok(
      "attempts after wrong code",
      service.from("otp_codes").select("attempts").eq("order_id", orderA.orderId).single(),
    );
    assertEqual(afterWrong.attempts, 1, "attempt counter incremented atomically");

    const good = await submitOtpOnly(orderA.orderId, emailA, codeA);
    assert(good.ok === true, "correct code accepted");
    const afterGood = await service.from("otp_codes").select("id").eq("order_id", orderA.orderId);
    assertEqual((afterGood.data ?? []).length, 0, "OTP row deleted (single-use)");

    const replay = await submitOtpOnly(orderA.orderId, emailA, codeA);
    assert(replay.ok === false, "replayed code rejected");

    // Five wrong attempts exhaust the code; the correct code is then rejected too.
    const orderB = await createStartedOrder({});
    const emailB = `${PREFIX}otp-verify-b-${suffix}@example.test`;
    const reqB = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Verify", email: emailB, phone: TEST_PHONE },
      orderId: orderB.orderId,
      sessionCookie: orderB.cookieValue,
      userId: null,
      ip: uniqueIp("verify-b"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(reqB.ok, "OTP requested for cap test");
    const codeB = otpCodeFrom(sent, orderB.orderId);
    const wrongB = codeB === "000000" ? "000001" : "000000";
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) {
      const attempt = await submitOtpOnly(orderB.orderId, emailB, wrongB);
      assert(attempt.ok === false, `wrong attempt ${i + 1} rejected`);
    }
    const capped = await submitOtpOnly(orderB.orderId, emailB, codeB);
    assert(capped.ok === false && capped.code === "too_many_attempts", "correct code rejected after 5 attempts");
    const attemptsB = await ok(
      "attempts capped",
      service.from("otp_codes").select("attempts").eq("order_id", orderB.orderId).single(),
    );
    assertEqual(attemptsB.attempts, OTP_MAX_ATTEMPTS, "attempts capped at 5");

    // Expired code rejected; bound email mismatch rejected.
    const orderC = await createStartedOrder({});
    const emailC = `${PREFIX}otp-verify-c-${suffix}@example.test`;
    const reqC = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "OTP Verify", email: emailC, phone: TEST_PHONE },
      orderId: orderC.orderId,
      sessionCookie: orderC.cookieValue,
      userId: null,
      ip: uniqueIp("verify-c"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(reqC.ok, "OTP requested for expiry test");
    const codeC = otpCodeFrom(sent, orderC.orderId);

    const mismatch = await submitOtpOnly(orderC.orderId, `${PREFIX}other-${suffix}@example.test`, codeC);
    assert(mismatch.ok === false && mismatch.code === "invalid", "code bound to email/order");

    const past = new Date(Date.now() - 60_000).toISOString();
    const updated = await service
      .from("otp_codes")
      .update({ expires_at: past })
      .eq("order_id", orderC.orderId);
    assert(!updated.error, "set OTP expired");
    const expired = await submitOtpOnly(orderC.orderId, emailC, codeC);
    assert(expired.ok === false && expired.code === "expired", "expired code rejected");
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 3. Signed upload URL + bucket limits (AC-17a)
  // ══════════════════════════════════════════════════════════════════════════
  await test("signed upload URL is bound to order+cookie and bucket enforces 5 MB (AC-17a)", async () => {
    const order = await createStartedOrder({});
    const otherOrder = await createStartedOrder({});

    const badExt = await mintProofUploadUrlCore(service, {
      orderId: order.orderId,
      ext: "gif",
      sessionCookie: order.cookieValue,
      userId: null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(badExt.ok === false && badExt.code === "invalid_input", "gif extension rejected");

    const wrongBinding = await mintProofUploadUrlCore(service, {
      orderId: otherOrder.orderId,
      ext: "png",
      sessionCookie: order.cookieValue,
      userId: null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(wrongBinding.ok === false && wrongBinding.code === "expired", "cookie bound to its own order");

    const forged = await mintProofUploadUrlCore(service, {
      orderId: order.orderId,
      ext: "png",
      sessionCookie: "forged.cookie",
      userId: null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(forged.ok === false && forged.code === "expired", "forged cookie rejected");

    const minted = await mintProofUploadUrlCore(service, {
      orderId: order.orderId,
      ext: "png",
      sessionCookie: order.cookieValue,
      userId: null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(minted.ok === true, `mint succeeds (${minted.ok ? "" : minted.message})`);
    assertEqual(minted.path, proofObjectPath(order.orderId, "png"), "path bound to order id");

    const png = await makePng(3);
    const upload = await anon.storage
      .from("payment-proofs")
      .uploadToSignedUrl(minted.path, minted.token, png, { contentType: "image/png" });
    assert(!upload.error, `direct upload to signed URL succeeds: ${upload.error?.message ?? ""}`);
    tracked.storagePaths.add(minted.path);

    const downloaded = await service.storage.from("payment-proofs").download(minted.path);
    assert(!downloaded.error && downloaded.data, "uploaded object downloadable by service role");
    const downloadedBytes = Buffer.from(await downloaded.data!.arrayBuffer());
    assertEqual(downloadedBytes.length, png.length, "stored bytes match uploaded bytes");

    // Oversized: 5 MB + 1 byte rejected by the bucket-level file_size_limit.
    const overMint = await mintProofUploadUrlCore(service, {
      orderId: order.orderId,
      ext: "png",
      sessionCookie: order.cookieValue,
      userId: null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(overMint.ok, "mint for oversized test");
    const over = await anon.storage
      .from("payment-proofs")
      .uploadToSignedUrl(overMint.path, overMint.token, Buffer.alloc(MAX_PROOF_BYTES + 1, 7), {
        contentType: "image/png",
      });
    assert(Boolean(over.error), "6 MB upload rejected by payment-proofs bucket limit");

    // Exactly 5 MB accepted by the bucket-level limit via the signed URL.
    const exact = await anon.storage
      .from("payment-proofs")
      .uploadToSignedUrl(overMint.path, overMint.token, Buffer.alloc(MAX_PROOF_BYTES, 7), {
        contentType: "image/png",
      });
    assert(!exact.error, `5 MB upload accepted: ${exact.error?.message ?? ""}`);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 4. Submit paths
  // ══════════════════════════════════════════════════════════════════════════
  let happyOrderId = "";
  let happyTxnId = "";
  let happyEmail = "";
  let existingUserId = "";
  let existingEmail = "";

  await test("submit happy path (new account): EXIF stripped, order pending, account created, E1/E2 hooks fired", async () => {
    const order = await createStartedOrder({});
    happyOrderId = order.orderId;
    happyEmail = `${PREFIX}happy-${suffix}@example.test`;
    happyTxnId = nextTxnId();
    const { sent, sender } = makeSender();

    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Happy Customer", email: happyEmail, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("happy-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, `OTP requested (${otpReq.ok ? "" : otpReq.message})`);
    const code = otpCodeFrom(sent, order.orderId);

    const jpegWithExif = await makeJpegWithExif();
    const originalMeta = await sharp(jpegWithExif).metadata();
    assert(originalMeta.exif, "test fixture has EXIF metadata before submit");
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "jpg",
      bytes: jpegWithExif,
    });
    sent.length = 0;

    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Happy Customer",
        email: happyEmail.toUpperCase(),
        phone: TEST_PHONE,
        password: "CheckoutPass!2345",
        transactionId: happyTxnId,
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: code,
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("happy-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === true, `submit succeeds (${result.ok ? "" : `${result.code}: ${result.message}`})`);
    assert(result.ok && result.session.type === "new", "session plan is new account");
    if (result.ok && result.session.type === "new") {
      tracked.userIds.add(result.session.userId);
      assertEqual(result.session.email, happyEmail, "normalized email");
      assertEqual(result.session.password, "CheckoutPass!2345", "password carried for sign-in");
    }
    assertEqual(result.orderId, order.orderId, "order id");
    assertEqual(result.orderNo, order.orderNo, "order_no matches");
    assertEqual(result.amountUsd, product.price_usd, "amount matches snapshot");

    const row = await ok(
      "load submitted order",
      service
        .from("orders")
        .select("*")
        .eq("id", order.orderId)
        .single(),
    );
    assertEqual(row.status, "pending", "status pending");
    assertEqual(row.payment_method_id, paymentMethodId, "payment method id snapshot");
    assertEqual(row.payment_method_name, paymentMethodName, "payment method name snapshot");
    assertEqual(row.transaction_id, happyTxnId, "transaction id");
    assertEqual(row.full_name, "Happy Customer", "full name");
    assertEqual(row.email, happyEmail, "email lowercased");
    assertEqual(row.phone, TEST_PHONE, "phone");
    assertEqual(row.screenshot_path, pathUploaded, "screenshot path");
    assertEqual(Number(row.amount_usd), product.price_usd, "amount never changed");
    assertEqual(row.product_title, product.title, "title never changed");
    assert(row.user_id, "order linked to new user");
    assertEqual(row.delivery_email_error, null, "no post-commit email error");

    const lookedUp = await service.rpc("auth_user_id_by_email", { p_email: happyEmail });
    assert(!lookedUp.error, "auth_user_id_by_email rpc works");
    assertEqual(lookedUp.data, row.user_id, "account created for email");

    const profile = await ok(
      "load profile",
      service.from("profiles").select("full_name, phone").eq("id", row.user_id).single(),
    );
    assertEqual(profile.full_name, "Happy Customer", "profile full_name updated");
    assertEqual(profile.phone, TEST_PHONE, "profile phone updated");

    // EXIF stripped and overwritten (FR-4.8).
    const stored = await service.storage.from("payment-proofs").download(pathUploaded);
    assert(!stored.error && stored.data, "sanitized proof still stored");
    const storedMeta = await sharp(Buffer.from(await stored.data!.arrayBuffer())).metadata();
    assertEqual(storedMeta.format, "jpeg", "sanitized image is jpeg");
    assertEqual(storedMeta.exif, undefined, "EXIF metadata stripped");

    // E1 + E2 post-commit hooks.
    const e1 = sent.find((payload) => payload.kind === "E1");
    const e2 = sent.find((payload) => payload.kind === "E2");
    assert(e1 && e1.kind === "E1", "E1 hook fired");
    assertEqual(e1.to, happyEmail, "E1 recipient");
    assertEqual(e1.orderNo, order.orderNo, "E1 order_no");
    assert(e2 && e2.kind === "E2", "E2 hook fired");
    assert(e2.to.includes(ADMIN_OTHER), "E2 goes to admin recipients");
    assertEqual(e2.adminUrl, `https://digiaura.digital/admin/orders/${order.orderId}`, "E2 deep link");
    assertEqual(e2.customerEmail, happyEmail, "E2 customer email");

    // Re-submitting the already-submitted order is friendly and creates nothing (AC-17d).
    const again = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Happy Customer",
        email: happyEmail,
        phone: TEST_PHONE,
        password: "CheckoutPass!2345",
        transactionId: happyTxnId,
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: code,
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("happy-again"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(again.ok === false && again.code === "already_submitted", "resubmit rejected as already submitted");
    const pendingRows = await service
      .from("orders")
      .select("id")
      .eq("email", happyEmail)
      .eq("status", "pending");
    assertEqual((pendingRows.data ?? []).length, 1, "exactly one pending order for the customer");
    assert(await storageObjectExists(pathUploaded), "winning submission keeps its proof object");

    // Mint now refuses because the order is no longer awaiting_payment.
    const mintAfter = await mintProofUploadUrlCore(service, {
      orderId: order.orderId,
      ext: "jpg",
      sessionCookie: order.cookieValue,
      userId: typeof row.user_id === "string" ? row.user_id : null,
      cookieSecret: COOKIE_SECRET,
    });
    assert(mintAfter.ok === false && mintAfter.code === "already_submitted", "mint refused after submit");
  });

  await test("Resend failure still leaves the order pending with delivery_email_error (AC-17e)", async () => {
    const order = await createStartedOrder({});
    const email = `${PREFIX}resendfail-${suffix}@example.test`;
    const txn = nextTxnId();
    const { sent, sender } = makeSender();

    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Fail Customer", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("resendfail-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, `OTP requested (${otpReq.ok ? "" : otpReq.message})`);
    const code = otpCodeFrom(sent, order.orderId);

    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: await makePng(9),
    });

    // E1/E2 fail exactly as a Resend outage would (FR-7.3 / AC-17e).
    const failingSender: EmailSender = async () => ({
      ok: false,
      error: "resend 401: API key is invalid",
    });
    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Fail Customer",
        email,
        phone: TEST_PHONE,
        password: "CheckoutPass!2345",
        transactionId: txn,
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: code,
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("resendfail-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: failingSender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === true, `order submitted despite email failure (${result.ok ? "" : `${result.code}: ${result.message}`})`);
    if (result.ok && result.session.type === "new") tracked.userIds.add(result.session.userId);

    const row = await ok(
      "load order after email failure",
      service.from("orders").select("status, delivery_email_error").eq("id", order.orderId).single(),
    );
    assertEqual(row.status, "pending", "order is pending after Resend failure");
    const error = String(row.delivery_email_error ?? "");
    assert(error.includes("E1"), `E1 failure recorded (${error})`);
    assert(error.includes("resend 401"), `Resend error surfaced (${error})`);
    assert(error.includes("E2"), `E2 failure recorded (${error})`);

    // The proof stays linked: an email problem never rolls back the order.
    assert(await storageObjectExists(pathUploaded), "proof object kept after email failure");
  });

  await test("double concurrent submit yields exactly one pending order (AC-17d)", async () => {
    const order = await createStartedOrder({});
    const email = `${PREFIX}double-${suffix}@example.test`;
    const txn = nextTxnId();
    const { sent, sender } = makeSender();

    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Double Submit", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("double-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const code = otpCodeFrom(sent, order.orderId);
    const png = await makePng(5);
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: png,
    });

    const runSubmit = () =>
      submitCheckoutCore({
        admin: service,
        rawInput: {
          fullName: "Double Submit",
          email,
          phone: TEST_PHONE,
          password: "DoublePass!2345",
          transactionId: txn,
          paymentMethodId,
          screenshotPath: pathUploaded,
          otp: code,
          turnstileToken: "tok",
          terms: true,
        },
        orderId: order.orderId,
        sessionCookie: order.cookieValue,
        userId: null,
        ip: uniqueIp("double-submit"),
        cookieSecret: COOKIE_SECRET,
        otpSecret: OTP_SECRET,
        turnstileSecret: TURNSTILE_SECRET,
        adminEmails: ADMIN_OTHER,
        siteUrl: "https://digiaura.digital",
        sendEmail: sender,
        fetchImpl: turnstileOk,
      });

    const [first, second] = await Promise.all([runSubmit(), runSubmit()]);
    const successCount = [first, second].filter((result) => result.ok).length;
    assertEqual(successCount, 1, "exactly one concurrent submit succeeds");
    for (const result of [first, second]) {
      if (result.ok && result.session.type === "new") tracked.userIds.add(result.session.userId);
    }

    const rows = await ok(
      "orders for email",
      service.from("orders").select("id, status").eq("email", email),
    );
    assertEqual(rows.length, 1, "exactly one order row for the email");
    assertEqual(rows[0].status, "pending", "order is pending");
    const orderRow = await ok(
      "order status",
      service.from("orders").select("status").eq("id", order.orderId).single(),
    );
    assertEqual(orderRow.status, "pending", "the pre-created order is pending exactly once");
  });

  await test("invalid screenshot magic bytes: object deleted, order untouched, no account created", async () => {
    const order = await createStartedOrder({});
    const email = `${PREFIX}badmagic-${suffix}@example.test`;
    const { sent, sender } = makeSender();
    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Bad Magic", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("badmagic-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const code = otpCodeFrom(sent, order.orderId);

    // Upload non-image bytes to the .png path via the signed URL.
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: Buffer.from("this is definitely not a png image"),
    });
    assert(await storageObjectExists(pathUploaded), "invalid file reached storage before submit");

    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Bad Magic",
        email,
        phone: TEST_PHONE,
        password: "BadMagicPass!2345",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: code,
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("badmagic-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === false && result.code === "invalid_screenshot", `bad magic rejected (${result.ok ? "ok" : result.code})`);
    assert(!(await storageObjectExists(pathUploaded)), "failed check deletes the uploaded object");
    const row = await ok(
      "order after bad magic",
      service.from("orders").select("status, screenshot_path, user_id").eq("id", order.orderId).single(),
    );
    assertEqual(row.status, "awaiting_payment", "order remains awaiting_payment");
    assertEqual(row.screenshot_path, null, "failed proof never linked");
    assertEqual(row.user_id, null, "no user linked");
    const userLookup = await service.rpc("auth_user_id_by_email", { p_email: email });
    assertEqual(userLookup.data, null, "no account created on failed submit");
  });

  await test("path outside the order prefix is rejected", async () => {
    const order = await createStartedOrder({});
    const other = await createStartedOrder({});
    const email = `${PREFIX}badpath-${suffix}@example.test`;
    const { sent, sender } = makeSender();
    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Bad Path", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("badpath-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Bad Path",
        email,
        phone: TEST_PHONE,
        password: "BadPathPass!2345",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: `${other.orderId}/proof.png`,
        otp: otpCodeFrom(sent, order.orderId),
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("badpath-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === false && result.code === "screenshot_invalid", "foreign path rejected");
    const row = await ok(
      "order still awaiting",
      service.from("orders").select("status").eq("id", order.orderId).single(),
    );
    assertEqual(row.status, "awaiting_payment", "order untouched");
  });

  await test("duplicate transaction ID rejected with rollback of new account", async () => {
    const order = await createStartedOrder({});
    const email = `${PREFIX}duptxn-${suffix}@example.test`;
    const { sent, sender } = makeSender();
    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Duplicate Txn", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("duptxn-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: await makePng(7),
    });

    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Duplicate Txn",
        email,
        phone: TEST_PHONE,
        password: "DupTxnPass!2345",
        transactionId: happyTxnId,
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: otpCodeFrom(sent, order.orderId),
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("duptxn-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === false && result.code === "duplicate_transaction", "duplicate txn rejected");
    assert(!(await storageObjectExists(pathUploaded)), "compensation deletes the uploaded object");
    const row = await ok(
      "order untouched after duplicate txn",
      service.from("orders").select("status, screenshot_path").eq("id", order.orderId).single(),
    );
    assertEqual(row.status, "awaiting_payment", "order stays awaiting_payment");
    assertEqual(row.screenshot_path, null, "no screenshot linked");
    const rolledBack = await service.rpc("auth_user_id_by_email", { p_email: email });
    assertEqual(rolledBack.data, null, "new account rolled back after failed update");
  });

  await test("admin-email block (allowlist and app_metadata.role=admin) uses generic message", async () => {
    const blockedEmail = `${PREFIX}blocked-${suffix}@example.test`;
    const order = await createStartedOrder({});
    const { sender } = makeSender();

    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Blocked Admin", email: blockedEmail, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("blocked-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: blockedEmail,
      sendEmail: sender,
    });
    assert(
      otpReq.ok === false &&
        otpReq.code === "admin_email_blocked" &&
        otpReq.message === "Please contact support to purchase with this email.",
      "allowlisted admin email blocked at OTP request with generic message",
    );

    const submitBlocked = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Blocked Admin",
        email: blockedEmail,
        phone: TEST_PHONE,
        password: "BlockedPass!2345",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: `${order.orderId}/proof.png`,
        otp: "123456",
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("blocked-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: blockedEmail,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(
      submitBlocked.ok === false &&
        submitBlocked.code === "admin_email_blocked" &&
        submitBlocked.message === "Please contact support to purchase with this email.",
      "blocked at submit before OTP/Turnstile with same generic message",
    );

    // Role-based block via app_metadata.role = 'admin' (not just allowlist).
    const adminEmail = `${PREFIX}role-admin-${suffix}@example.test`;
    const created = await service.auth.admin.createUser({
      email: adminEmail,
      password: "RoleAdminPass!2345",
      email_confirm: true,
      app_metadata: { role: "admin" },
    });
    if (created.error || !created.data.user) throw new Error("create admin test user failed");
    tracked.userIds.add(created.data.user.id);

    const rpcBlocked = await service.rpc("admin_email_blocked", { p_email: adminEmail.toUpperCase() });
    assert(!rpcBlocked.error && rpcBlocked.data === true, "admin_email_blocked rpc true for admin role");

    const order2 = await createStartedOrder({});
    const req2 = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Role Admin", email: adminEmail, phone: TEST_PHONE },
      orderId: order2.orderId,
      sessionCookie: order2.cookieValue,
      userId: null,
      ip: uniqueIp("role-admin-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(req2.ok === false && req2.code === "admin_email_blocked", "admin role email blocked without allowlist");
  });

  await test("Turnstile failure rejects submit before OTP without consuming the code", async () => {
    const order = await createStartedOrder({});
    const email = `${PREFIX}turnstile-${suffix}@example.test`;
    const { sent, sender } = makeSender();
    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Captcha Fail", email, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("captcha-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const code = otpCodeFrom(sent, order.orderId);
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: await makePng(9),
    });

    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Captcha Fail",
        email,
        phone: TEST_PHONE,
        password: "CaptchaPass!2345",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: code,
        turnstileToken: "bad-token",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("captcha-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileFail,
    });
    assert(result.ok === false && result.code === "captcha_failed", "turnstile failure rejected");
    const row = await ok(
      "order untouched after captcha failure",
      service.from("orders").select("status").eq("id", order.orderId).single(),
    );
    assertEqual(row.status, "awaiting_payment", "order still awaiting_payment");
    const otpRow = await service.from("otp_codes").select("attempts").eq("order_id", order.orderId);
    assertEqual(otpRow.data?.[0]?.attempts, 0, "OTP not consumed when Turnstile fails");
  });

  await test("existing account signs in silently without a password; logged-in checkout locks email", async () => {
    existingEmail = `${PREFIX}existing-${suffix}@example.test`;
    const created = await service.auth.admin.createUser({
      email: existingEmail,
      password: "ExistingPass!2345",
      email_confirm: true,
      user_metadata: { full_name: "Existing User" },
    });
    if (created.error || !created.data.user) throw new Error("create existing test user failed");
    existingUserId = created.data.user.id;
    tracked.userIds.add(existingUserId);

    // Guest checkout with an email that already has an account: no password.
    const order = await createStartedOrder({});
    const { sent, sender } = makeSender();
    const otpReq = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Existing User", email: existingEmail, phone: TEST_PHONE },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("existing-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: sender,
    });
    assert(otpReq.ok, "OTP requested");
    const pathUploaded = await uploadProofViaSignedUrl({
      orderId: order.orderId,
      cookie: order.cookieValue,
      ext: "png",
      bytes: await makePng(11),
    });
    const result = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Existing User",
        email: existingEmail,
        phone: TEST_PHONE,
        password: "",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: pathUploaded,
        otp: otpCodeFrom(sent, order.orderId),
        turnstileToken: "tok",
        terms: true,
      },
      orderId: order.orderId,
      sessionCookie: order.cookieValue,
      userId: null,
      ip: uniqueIp("existing-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: sender,
      fetchImpl: turnstileOk,
    });
    assert(result.ok === true, `existing account submit succeeds (${result.ok ? "" : `${result.code}: ${result.message}`})`);
    assert(result.ok && result.session.type === "existing", "session plan is existing (silent sign-in)");
    if (result.ok && result.session.type === "existing") {
      assertEqual(result.session.userId, existingUserId, "existing account matched");
    }
    const row = await ok(
      "existing order row",
      service.from("orders").select("user_id, status").eq("id", order.orderId).single(),
    );
    assertEqual(row.user_id, existingUserId, "order linked to existing account");
    assertEqual(row.status, "pending", "order pending");

    // Logged-in customer: startOrder attaches to user, email is locked, session unchanged.
    const userStart = await startOrderCore(service, {
      slug: product.slug,
      sessionCookie: null,
      userId: existingUserId,
      ip: uniqueIp("logged-start"),
      cookieSecret: COOKIE_SECRET,
    });
    assert(userStart.ok, "logged-in startOrder succeeds");
    if (!userStart.ok) throw new Error("unreachable");
    trackOrder(userStart.orderId);
    const userStartReuse = await startOrderCore(service, {
      slug: product.slug,
      sessionCookie: null,
      userId: existingUserId,
      ip: uniqueIp("logged-start"),
      cookieSecret: COOKIE_SECRET,
    });
    assert(userStartReuse.ok && userStartReuse.reused === true && userStartReuse.orderId === userStart.orderId, "logged-in startOrder reuses own awaiting order");

    const orderRow = await ok(
      "logged-in awaiting order",
      service.from("orders").select("user_id").eq("id", userStart.orderId).single(),
    );
    assertEqual(orderRow.user_id, existingUserId, "logged-in awaiting order bound to user");

    const { sent: loggedSent, sender: loggedSender } = makeSender();
    const loggedOtp = await requestCheckoutOtpCore(service, {
      rawInput: { fullName: "Existing User", email: "attacker@example.test", phone: TEST_PHONE },
      orderId: userStart.orderId,
      sessionCookie: userStart.cookieValue,
      userId: existingUserId,
      userEmail: existingEmail,
      ip: uniqueIp("logged-otp"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      adminEmails: ADMIN_OTHER,
      sendEmail: loggedSender,
    });
    assert(loggedOtp.ok, "logged-in OTP requested");
    const loggedE0 = loggedSent.find((payload) => payload.kind === "E0");
    assert(loggedE0 && loggedE0.kind === "E0", "E0 captured");
    assertEqual(loggedE0.to, existingEmail, "E0 goes to the locked session email, not form input");

    const loggedPath = await uploadProofViaSignedUrl({
      orderId: userStart.orderId,
      cookie: userStart.cookieValue,
      ext: "png",
      bytes: await makePng(13),
      userId: existingUserId,
    });
    const loggedResult = await submitCheckoutCore({
      admin: service,
      rawInput: {
        fullName: "Existing User Updated",
        email: "attacker@example.test",
        phone: "+1 555 010 9999",
        password: "",
        transactionId: nextTxnId(),
        paymentMethodId,
        screenshotPath: loggedPath,
        otp: otpCodeFrom(loggedSent, userStart.orderId),
        turnstileToken: "tok",
        terms: true,
      },
      orderId: userStart.orderId,
      sessionCookie: userStart.cookieValue,
      userId: existingUserId,
      userEmail: existingEmail,
      ip: uniqueIp("logged-submit"),
      cookieSecret: COOKIE_SECRET,
      otpSecret: OTP_SECRET,
      turnstileSecret: TURNSTILE_SECRET,
      adminEmails: ADMIN_OTHER,
      siteUrl: "https://digiaura.digital",
      sendEmail: loggedSender,
      fetchImpl: turnstileOk,
    });
    assert(loggedResult.ok === true, `logged-in submit succeeds (${loggedResult.ok ? "" : `${loggedResult.code}: ${loggedResult.message}`})`);
    assert(loggedResult.ok && loggedResult.session.type === "unchanged", "session unchanged for logged-in user");
    const loggedRow = await ok(
      "logged-in submitted order",
      service.from("orders").select("email, user_id, status").eq("id", userStart.orderId).single(),
    );
    assertEqual(loggedRow.email, existingEmail, "email locked to session email despite form input");
    assertEqual(loggedRow.user_id, existingUserId, "order stays with logged-in user");
    assertEqual(loggedRow.status, "pending", "order pending");
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 5. Hourly maintenance: purge, orphan sweep, E3/E4 retry
  // ══════════════════════════════════════════════════════════════════════════
  await test("hourly job purges awaiting >48h + files, sweeps orphans/stale files, keeps fresh awaiting orders", async () => {
    const oldCreatedAt = new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString();
    const oldOrder = await ok(
      "insert stale awaiting order",
      service
        .from("orders")
        .insert({
          product_id: product.id,
          product_title: product.title,
          amount_usd: product.price_usd,
          created_at: oldCreatedAt,
        })
        .select("id")
        .single(),
    );
    trackOrder(oldOrder.id);
    const oldPath = `${oldOrder.id}/proof.png`;
    await ok(
      "upload stale proof",
      service.storage
        .from("payment-proofs")
        .upload(oldPath, await makePng(15), { contentType: "image/png" }),
    );

    const fresh = await createStartedOrder({});
    const freshPath = `${fresh.orderId}/proof.png`;
    await ok(
      "upload fresh awaiting proof",
      service.storage
        .from("payment-proofs")
        .upload(freshPath, await makePng(17), { contentType: "image/png" }),
    );

    // Orphan folder with no order row.
    const orphanFolder = randomUUID();
    const orphanPath = `${orphanFolder}/proof.png`;
    await ok(
      "upload orphan proof",
      service.storage
        .from("payment-proofs")
        .upload(orphanPath, await makePng(19), { contentType: "image/png" }),
    );
    tracked.storagePaths.add(orphanPath);

    // Stale second file for a submitted order (happyOrderId is pending with proof.jpg).
    const staleForSubmitted = `${happyOrderId}/proof.png`;
    await ok(
      "upload stale file for submitted order",
      service.storage
        .from("payment-proofs")
        .upload(staleForSubmitted, await makePng(21), { contentType: "image/png" }),
    );

    const stats = await runHourlyMaintenance({ admin: service, sendEmail: okSender });
    assert(stats.ok, `hourly job ok: ${stats.errors.join("; ")}`);
    assert(stats.purgedOrders >= 1, `old awaiting order purged (purgedOrders=${stats.purgedOrders})`);
    assert(stats.orphansRemoved >= 2, `orphans removed (orphansRemoved=${stats.orphansRemoved})`);

    const oldRow = await service.from("orders").select("id").eq("id", oldOrder.id);
    assertEqual((oldRow.data ?? []).length, 0, "stale order deleted");
    assert(!(await storageObjectExists(oldPath)), "stale proof file deleted with order");

    const freshRow = await service.from("orders").select("id").eq("id", fresh.orderId);
    assertEqual((freshRow.data ?? []).length, 1, "fresh awaiting order kept");
    assert(await storageObjectExists(freshPath), "fresh awaiting proof kept");

    assert(!(await storageObjectExists(orphanPath)), "orphan folder file swept");
    assert(!(await storageObjectExists(staleForSubmitted)), "stale file for submitted order swept");
    assert(
      await storageObjectExists(proofObjectPath(happyOrderId, "jpg")),
      "referenced proof of submitted order kept",
    );

    // Idempotent second run.
    const secondRun = await runHourlyMaintenance({ admin: service, sendEmail: okSender });
    assert(secondRun.ok, "second hourly run ok");
    assertEqual(secondRun.purgedOrders, 0, "second run purges nothing");
    const freshAgain = await service.from("orders").select("id").eq("id", fresh.orderId);
    assertEqual((freshAgain.data ?? []).length, 1, "fresh order survives second run");
  });

  await test("hourly job retries failed E3/E4 up to 3 attempts, flags, then succeeds when sending works", async () => {
    const insertFlaggedOrder = async (values: {
      status: "approved" | "rejected";
      email: string;
      rejectionReason?: string | null;
      attempts?: number;
    }) => {
      const row = await ok(
        `insert ${values.status} order`,
        service
          .from("orders")
          .insert({
            user_id: existingUserId,
            product_id: product.id,
            product_title: product.title,
            amount_usd: product.price_usd,
            full_name: "Retry Test",
            email: values.email,
            phone: TEST_PHONE,
            status: values.status,
            rejection_reason: values.rejectionReason ?? null,
            delivery_email_error: "initial failure",
            delivery_email_attempts: values.attempts ?? 0,
          })
          .select("id")
          .single(),
      );
      trackOrder(row.id);
      return row.id as string;
    };

    const approvedFail = await insertFlaggedOrder({
      status: "approved",
      email: `${PREFIX}retry-approved-fail-${suffix}@example.test`,
    });
    const rejectedFail = await insertFlaggedOrder({
      status: "rejected",
      email: `${PREFIX}retry-rejected-fail-${suffix}@example.test`,
      rejectionReason: "Blurry screenshot",
    });

    const failingSender: EmailSender = async () => ({ ok: false, error: "resend down" });
    for (let run = 1; run <= DELIVERY_MAX_ATTEMPTS; run += 1) {
      const stats = await runHourlyMaintenance({ admin: service, sendEmail: failingSender });
      assert(stats.ok, `failing-send run ${run} completes without infra errors: ${stats.errors.join("; ")}`);
      assert(stats.retriesAttempted >= 2, `run ${run} attempted the failed deliveries`);
    }

    for (const id of [approvedFail, rejectedFail]) {
      const row = await ok(
        "flagged order",
        service
          .from("orders")
          .select("delivery_email_attempts, delivery_email_sent_at, delivery_email_error")
          .eq("id", id)
          .single(),
      );
      assertEqual(row.delivery_email_attempts, DELIVERY_MAX_ATTEMPTS, "attempts capped at 3");
      assertEqual(row.delivery_email_sent_at, null, "not marked sent");
      assertEqual(row.delivery_email_error, "resend down", "error kept flagged");
    }

    // Fourth run: attempts already at 3, so these orders are no longer retried.
    const fourth = await runHourlyMaintenance({ admin: service, sendEmail: failingSender });
    assert(fourth.ok, "4th run ok");
    for (const id of [approvedFail, rejectedFail]) {
      const row = await ok(
        "order after 4th run",
        service
          .from("orders")
          .select("delivery_email_attempts")
          .eq("id", id)
          .single(),
      );
      assertEqual(row.delivery_email_attempts, DELIVERY_MAX_ATTEMPTS, "no retry beyond 3 attempts");
    }

    // Success path: E3 and E4 hooks deliver and clear the error flag.
    const approvedEmail = `${PREFIX}retry-approved-ok-${suffix}@example.test`;
    const rejectedEmail = `${PREFIX}retry-rejected-ok-${suffix}@example.test`;
    const approvedOk = await insertFlaggedOrder({
      status: "approved",
      email: approvedEmail,
      attempts: 1,
    });
    const rejectedOk = await insertFlaggedOrder({
      status: "rejected",
      email: rejectedEmail,
      rejectionReason: "Amount mismatch",
    });

    const { sent, sender } = makeSender();
    const successRun = await runHourlyMaintenance({ admin: service, sendEmail: sender });
    assert(successRun.ok, "success run ok");
    assert(successRun.retriesSucceeded >= 2, "both retryable orders delivered");

    const approvedRow = await ok(
      "approved order after retry",
      service
        .from("orders")
        .select("delivery_email_attempts, delivery_email_sent_at, delivery_email_error")
        .eq("id", approvedOk)
        .single(),
    );
    assert(approvedRow.delivery_email_sent_at, "approved order marked sent");
    assertEqual(approvedRow.delivery_email_error, null, "approved error cleared");
    assertEqual(approvedRow.delivery_email_attempts, 2, "approved attempts incremented");

    const rejectedRow = await ok(
      "rejected order after retry",
      service
        .from("orders")
        .select("delivery_email_attempts, delivery_email_sent_at, delivery_email_error")
        .eq("id", rejectedOk)
        .single(),
    );
    assert(rejectedRow.delivery_email_sent_at, "rejected order marked sent");
    assertEqual(rejectedRow.delivery_email_error, null, "rejected error cleared");
    assertEqual(rejectedRow.delivery_email_attempts, 1, "rejected attempts incremented");

    const e3 = sent.find((payload) => payload.kind === "E3");
    const e4 = sent.find((payload) => payload.kind === "E4");
    assert(e3 && e3.kind === "E3" && e3.to === approvedEmail, "E3 sent to approved customer");
    assert(
      e4 && e4.kind === "E4" && e4.to === rejectedEmail && e4.rejectionReason === "Amount mismatch",
      "E4 sent to rejected customer with reason",
    );
  });

  // 0006 check constraint: a submitted order must carry its customer + account.
  await test("orders_submitted_required blocks non-awaiting order without customer fields", async () => {
    const order = await createStartedOrder({});
    const result = await service
      .from("orders")
      .update({ status: "pending" })
      .eq("id", order.orderId);
    assert(Boolean(result.error), "check constraint rejects pending order without customer/account");
  });

  // ── M5: account & downloads (T5.4/T5.5, AC-17h "Download works") ──────────
  await test("download core: session + token auth, expiry, revocation, 50-cap and audit (AC-17h)", async () => {
    assert(existingUserId, "existing test account is available for the download test");

    // Fresh product with a real object in the private `products` bucket —
    // never mutate a seed product's file_path.
    const category = await ok(
      "subcategory for the download test product",
      service
        .from("categories")
        .select("id")
        .not("parent_id", "is", null)
        .limit(1)
        .maybeSingle<{ id: string }>(),
    );
    const objectPath = `dl-test-${suffix}/deliverable.txt`;
    const bytes = Buffer.from("DG AURA M5 download integration test\n");
    const uploaded = await service.storage.from("products").upload(objectPath, bytes, {
      contentType: "text/plain",
      upsert: false,
    });
    if (uploaded.error) throw new Error(`upload test deliverable: ${uploaded.error.message}`);

    let dlOrderId: string | null = null;
    let dlProductId: string | null = null;
    try {
      const dlProduct = await ok(
        "insert download test product",
        service
          .from("products")
          .insert({
            category_id: category.id,
            title: "M5 Download Test Product",
            slug: `dl-test-${suffix}`,
            tagline: "Temporary integration-test deliverable",
            description: "Created and removed by the M5 download integration test.",
            price_usd: 5,
            status: "draft",
            file_path: objectPath,
            file_name: "deliverable.txt",
            file_size_bytes: bytes.length,
          })
          .select("id, title")
          .single(),
      );
      dlProductId = dlProduct.id as string;

      const orderRow = await ok(
        "insert approved download order",
        service
          .from("orders")
          .insert({
            user_id: existingUserId,
            product_id: dlProductId,
            product_title: dlProduct.title,
            amount_usd: 5,
            full_name: "Download Test",
            email: `${PREFIX}dl-${suffix}@example.test`,
            phone: TEST_PHONE,
            status: "approved",
          })
          .select("id")
          .single(),
      );
      dlOrderId = orderRow.id as string;
      trackOrder(dlOrderId);

      // 1) Owning session (the /account Download button path).
      const bySession = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        userId: existingUserId,
      });
      if (!bySession.ok) throw new Error(`session download failed: ${bySession.reason}`);
      assert(
        bySession.url.includes("/storage/v1/object/sign/products/"),
        "signed URL points at the private products bucket",
      );
      assertEqual(bySession.fileName, "deliverable.txt", "file name for Content-Disposition");

      // Audit fields recorded (FR-9.1).
      const audited = await ok(
        "read download audit fields",
        service
          .from("orders")
          .select("download_count, last_downloaded_at")
          .eq("id", dlOrderId)
          .single(),
      );
      assertEqual(Number(audited.download_count), 1, "download_count incremented");
      assert(audited.last_downloaded_at, "last_downloaded_at recorded");

      // 2) Identity rules: none -> 401, stranger -> 403, unknown id -> 404.
      const anonymous = await requestDownloadCore({ admin: service, orderId: dlOrderId });
      assert(!anonymous.ok && anonymous.reason === "unauthorized", "no identity -> unauthorized");
      const stranger = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        userId: randomUUID(),
      });
      assert(!stranger.ok && stranger.reason === "forbidden", "other user -> forbidden");
      const missing = await requestDownloadCore({
        admin: service,
        orderId: "00000000-0000-4000-8000-000000000099",
        userId: existingUserId,
      });
      assert(!missing.ok && missing.reason === "not_found", "unknown order -> not_found");

      // 3) Token path (the E3 link, logged out).
      const issued = await issueDownloadToken({ admin: service, orderId: dlOrderId });
      if (!issued.ok) throw new Error(`token issue failed: ${issued.reason}`);
      const storedHash = await ok(
        "read stored token hash",
        service.from("orders").select("download_token_hash").eq("id", dlOrderId).single(),
      );
      assertEqual(
        storedHash.download_token_hash,
        hashDownloadToken(issued.token),
        "only the SHA-256 hash is stored",
      );

      const byToken = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: issued.token,
      });
      assert(byToken.ok, `token download failed: ${byToken.ok ? "" : byToken.reason}`);

      const tampered = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: `${issued.token}x`,
      });
      assert(!tampered.ok && tampered.reason === "forbidden", "tampered token -> forbidden");
      const foreign = mintDownloadToken();
      const unknownToken = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: foreign.token,
      });
      assert(!unknownToken.ok && unknownToken.reason === "forbidden", "unissued token -> forbidden");

      // 4) Expiry (90 days, FR-9.1) -> token_expired.
      await service
        .from("orders")
        .update({ download_token_expires_at: "2026-01-01T00:00:00.000Z" })
        .eq("id", dlOrderId);
      const expired = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: issued.token,
      });
      assert(!expired.ok && expired.reason === "token_expired", "expired token -> token_expired");
      await service
        .from("orders")
        .update({ download_token_expires_at: downloadTokenExpiry(new Date()) })
        .eq("id", dlOrderId);

      // 5) 50-download cap on the token path; the owner's session path stays open.
      await service
        .from("orders")
        .update({ download_count: DOWNLOAD_MAX_COUNT })
        .eq("id", dlOrderId);
      const capped = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: issued.token,
      });
      assert(!capped.ok && capped.reason === "download_limit", "50-download cap enforced");
      const afterCap = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        userId: existingUserId,
      });
      assert(afterCap.ok, "session download unaffected by the token cap");

      // 6) Revocation kills the link immediately (FR-9.3).
      await revokeDownloadToken({ admin: service, orderId: dlOrderId });
      const revoked = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        token: issued.token,
      });
      assert(!revoked.ok && revoked.reason === "token_revoked", "revoked token -> token_revoked");

      // 7) Only approved orders deliver (FR-9.1).
      await service.from("orders").update({ status: "pending" }).eq("id", dlOrderId);
      const notApproved = await requestDownloadCore({
        admin: service,
        orderId: dlOrderId,
        userId: existingUserId,
      });
      assert(
        !notApproved.ok && notApproved.reason === "not_approved",
        "pending order -> not_approved",
      );
      await service.from("orders").update({ status: "approved" }).eq("id", dlOrderId);
    } finally {
      // Order first (FK), then product, then the storage object.
      if (dlOrderId) await service.from("orders").delete().eq("id", dlOrderId);
      if (dlProductId) await service.from("products").delete().eq("id", dlProductId);
      await service.storage.from("products").remove([objectPath]);
    }
  });

  await test("changePasswordCore requires the current password (AC-17h password change)", async () => {
    const email = `${PREFIX}pw-${suffix}@example.test`;
    const created = await service.auth.admin.createUser({
      email,
      password: "Initial-Pass!2345",
      email_confirm: true,
      user_metadata: { full_name: "Password Test" },
    });
    if (created.error || !created.data.user) {
      throw new Error(`create password-test user failed: ${created.error?.message ?? "no user"}`);
    }
    tracked.userIds.add(created.data.user.id);

    const client = createClient(url, anonKey, { auth: { ...baseAuth } });

    const wrong = await changePasswordCore({
      supabase: client,
      email,
      currentPassword: "Not-The-Right-1",
      newPassword: "Brand-New-Pass!1",
    });
    assert(!wrong.ok && wrong.code === "wrong_current", "wrong current password rejected");

    const changed = await changePasswordCore({
      supabase: client,
      email,
      currentPassword: "Initial-Pass!2345",
      newPassword: "Brand-New-Pass!1",
    });
    assert(changed.ok, "correct current password changes the password");

    const oldLogin = await client.auth.signInWithPassword({
      email,
      password: "Initial-Pass!2345",
    });
    assert(Boolean(oldLogin.error), "old password no longer signs in");
    const newLogin = await client.auth.signInWithPassword({
      email,
      password: "Brand-New-Pass!1",
    });
    assert(Boolean(newLogin.data.session), "new password signs in");
  });
}

async function submitOtpOnly(orderId: string, email: string, code: string) {
  // Import here to keep the top-level imports focused; verifyOtpCore is pure DB.
  const { verifyOtpCore } = await import("@/lib/otp");
  return verifyOtpCore(service, { orderId, email, code, secret: OTP_SECRET });
}

main()
  .catch((error: unknown) => {
    console.error(`[checkout-test] fatal: ${error instanceof Error ? error.message : String(error)}`);
    failures.push(`fatal: ${error instanceof Error ? error.message : String(error)}`);
  })
  .finally(async () => {
    try {
      await cleanup();
    } catch (error) {
      console.error(
        `[checkout-test] cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    console.log(`\n[checkout-test] passed=${passed} failed=${failures.length}`);
    if (failures.length > 0) {
      for (const failure of failures) console.error(`  - ${failure}`);
      process.exitCode = 1;
    }
  });
