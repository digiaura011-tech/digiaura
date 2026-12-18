/**
 * Resend transactional-email client (FR-7, T4.1).
 *
 * Post-commit semantics: callers treat the result as data — a failure is
 * returned as `{ ok: false, error }` (never thrown) so an order/account flow
 * is never failed by an email problem (FR-4.9 / FR-7.3, AC-17e).
 *
 * Sending rules:
 *  - `EMAIL_DEV_MODE=true`  -> log the full payload (incl. OTP code) and report
 *    success; production rejects `EMAIL_DEV_MODE=true` in `lib/env.ts`.
 *  - otherwise POST https://api.resend.com/emails with `RESEND_API_KEY` and
 *    `RESEND_FROM_EMAIL`, rendering the branded E0-E4 template (FR-7.1).
 *
 * Quota guard (T4.5, FR-7.4): every send increments a durable daily counter
 * (bucket `email:day:<UTC date>` in `rate_limits` via `rate_limit_hit`;
 * in-memory fallback when no client is supplied). Each send logs
 * `[email:quota] day=… kind=… sent=N/100 remaining=M`, a warning is logged at
 * >= 70% (runbook alert, docs/ops-runbook.md), and a send past the Resend Free
 * daily limit of 100 returns `{ ok: false, error: "daily email quota reached" }`
 * so callers record the error instead of failing the order.
 *
 * No server-only imports: unit tests construct the sender with a stub transport.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hitDbRateLimit } from "@/lib/rate-limit";
import type { EmailDeliveryResult, EmailPayload, EmailSender } from "@/lib/email/hooks";
import { renderEmail } from "@/lib/email/templates";

/** Resend Free plan: 100 emails/day, 3 000/month (FR-7.4). */
export const EMAIL_DAILY_LIMIT = 100;

/** Runbook alert threshold: 70% of the daily quota (T4.5). */
export const EMAIL_QUOTA_ALERT_AT = 70;

/** Durable quota bucket prefix (`rate_limits.bucket`, one row per UTC day). */
export const EMAIL_QUOTA_BUCKET_PREFIX = "email:day:";

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "DG AURA <orders@digiaura.digital>";

export type ResendTransport = (url: string, init: RequestInit) => Promise<Response>;

export type ResendSenderOptions = {
  /** Service-role client for the durable daily quota counter (best-effort). */
  client?: SupabaseClient;
  /** Test hook; defaults to global `fetch`. */
  transport?: ResendTransport;
  /** Test hook; defaults to `process.env` at send time. */
  env?: { apiKey?: string; from?: string; devMode?: boolean };
  /** Test hook; defaults to `new Date()`. */
  now?: () => Date;
};

type QuotaState = {
  day: string;
  allowed: boolean;
  /** Emails counted today, or null when the counter was unavailable. */
  sent: number | null;
  remaining: number | null;
};

/** In-memory fallback for the daily count when no client is supplied. */
const memoryCounters = new Map<string, number>();

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Increment and read the daily quota. Best-effort: if the durable counter is
 * unavailable the send is allowed (availability over bookkeeping) and the
 * failure is logged.
 */
async function trackQuota(
  client: SupabaseClient | undefined,
  now: Date,
): Promise<QuotaState> {
  const day = utcDay(now);

  if (client) {
    try {
      const result = await hitDbRateLimit(client, {
        bucket: `${EMAIL_QUOTA_BUCKET_PREFIX}${day}`,
        windowSeconds: 86_400,
        limit: EMAIL_DAILY_LIMIT,
      });
      const sent = EMAIL_DAILY_LIMIT - result.remaining;
      return { day, allowed: result.allowed, sent, remaining: result.remaining };
    } catch (error) {
      console.error(
        `[email:quota] counter unavailable, allowing send: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { day, allowed: true, sent: null, remaining: null };
    }
  }

  const count = (memoryCounters.get(day) ?? 0) + 1;
  memoryCounters.set(day, count);
  const remaining = Math.max(EMAIL_DAILY_LIMIT - count, 0);
  return { day, allowed: count <= EMAIL_DAILY_LIMIT, sent: count, remaining };
}

function logQuota(quota: QuotaState, kind: EmailPayload["kind"]): void {
  if (quota.sent === null) {
    console.info(`[email:quota] day=${quota.day} kind=${kind} sent=unknown`);
    return;
  }
  console.info(
    `[email:quota] day=${quota.day} kind=${kind} sent=${quota.sent}/${EMAIL_DAILY_LIMIT} remaining=${quota.remaining ?? 0}`,
  );
  if (quota.sent >= EMAIL_QUOTA_ALERT_AT) {
    console.warn(
      `[email:quota] ${quota.sent}/${EMAIL_DAILY_LIMIT} emails used today (${Math.round(
        (quota.sent / EMAIL_DAILY_LIMIT) * 100,
      )}%) — review docs/ops-runbook.md and decide on a Resend upgrade`,
    );
  }
}

async function errorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string; error?: string };
    const detail = body.message ?? body.error ?? "";
    return detail.slice(0, 200);
  } catch {
    return "";
  }
}

/** Build a Resend sender. The exported default reads `process.env` per send. */
export function createResendSender(options: ResendSenderOptions = {}): EmailSender {
  return async (payload: EmailPayload): Promise<EmailDeliveryResult> => {
    const env = options.env ?? {};
    const devMode = env.devMode ?? process.env.EMAIL_DEV_MODE === "true";
    if (devMode) {
      console.info(`[email:dev] ${JSON.stringify(payload)}`);
      return { ok: true };
    }

    const apiKey = env.apiKey ?? cleanEnv(process.env.RESEND_API_KEY);
    if (!apiKey) {
      return { ok: false, error: "RESEND_API_KEY is not configured" };
    }

    // Quota is counted per attempt (Resend counts attempts too).
    const quota = await trackQuota(options.client, (options.now ?? (() => new Date()))());
    if (!quota.allowed) {
      console.warn(
        `[email:quota] day=${quota.day} blocked kind=${payload.kind} limit=${EMAIL_DAILY_LIMIT}`,
      );
      return {
        ok: false,
        error: `daily email quota reached (${EMAIL_DAILY_LIMIT}/day)`,
      };
    }

    const from = env.from ?? cleanEnv(process.env.RESEND_FROM_EMAIL) ?? DEFAULT_FROM;
    const rendered = renderEmail(payload);
    const transport = options.transport ?? defaultTransport;

    try {
      const response = await transport(RESEND_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          from,
          to: Array.isArray(payload.to) ? payload.to : [payload.to],
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        }),
      });
      if (!response.ok) {
        const detail = await errorDetail(response);
        logQuota(quota, payload.kind);
        return {
          ok: false,
          error: `resend ${response.status}${detail ? `: ${detail}` : ""}`,
        };
      }
      logQuota(quota, payload.kind);
      return { ok: true };
    } catch (error) {
      logQuota(quota, payload.kind);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}

function cleanEnv(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

const defaultTransport: ResendTransport = (url, init) => fetch(url, init);

/** Production default sender (used by the checkout/OTP/hourly cores). */
export const deliverEmailResend: EmailSender = createResendSender();
