/**
 * Security headers baseline + report-only CSP (specs.md §7; plan.md T2.9).
 * CSP enforcement lands in T7.2 — until then it is sent as
 * Content-Security-Policy-Report-Only so violations are visible without
 * breaking the storefront.
 */

const SUPABASE_ORIGIN = "https://*.supabase.co";
const SUPABASE_WS = "wss://*.supabase.co";
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

export function buildCspReportOnly(): string {
  return [
    "default-src 'self'",
    // Next.js streams inline bootstrap scripts; Turnstile loads its widget script.
    "script-src 'self' 'unsafe-inline' " + TURNSTILE_ORIGIN,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${SUPABASE_ORIGIN}`,
    "font-src 'self' data:",
    `connect-src 'self' ${SUPABASE_ORIGIN} ${SUPABASE_WS} ${TURNSTILE_ORIGIN}`,
    `frame-src ${TURNSTILE_ORIGIN}`,
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export type HeaderEntry = { key: string; value: string };

export function securityHeaders(): HeaderEntry[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
    {
      key: "Strict-Transport-Security",
      value: "max-age=31536000; includeSubDomains",
    },
    { key: "Content-Security-Policy-Report-Only", value: buildCspReportOnly() },
  ];
}
