/**
 * Client IP extraction for DB-backed rate limits (FR-8.7, T3.2/T3.6).
 * Uses the first `x-forwarded-for` hop (the original client) and falls back
 * to `x-real-ip`. The Hostinger proxy behavior is verified at first deploy
 * (T3.14 / T8.1); values are normalized and truncated so they are safe as
 * `rate_limits.bucket` suffixes.
 */

const MAX_IP_LENGTH = 45;

export function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return "unknown";
  let value = raw.split(",")[0]?.trim() ?? "";
  value = value.replace(/^"|"$/g, "").trim();
  if (!value) return "unknown";

  // Bracketed IPv6, optionally with a port: "[::1]:443" or "[::1]".
  if (value.startsWith("[")) {
    const close = value.indexOf("]");
    if (close > 0) value = value.slice(1, close);
  } else {
    // Bare IPv4 with a port: "203.0.113.7:54321".
    const withPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(value);
    if (withPort) value = withPort[1];
  }

  if (value.length === 0 || value.length > MAX_IP_LENGTH) {
    return value.slice(0, MAX_IP_LENGTH) || "unknown";
  }
  return /^[0-9a-fA-F:.]+$/.test(value) ? value.toLowerCase() : "unknown";
}

export function clientIpFromForwardedFor(
  forwardedFor: string | null | undefined,
  realIp?: string | null,
): string {
  const fromXff = normalizeIp(forwardedFor);
  if (fromXff !== "unknown") return fromXff;
  return normalizeIp(realIp);
}
