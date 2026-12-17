import { describe, expect, it } from "vitest";
import { buildCspReportOnly, securityHeaders } from "@/lib/headers";

describe("security headers baseline", () => {
  it("includes the baseline hardening headers", () => {
    const headers = Object.fromEntries(securityHeaders().map((h) => [h.key, h.value]));
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Strict-Transport-Security"]).toContain("max-age=31536000");
  });

  it("sends the CSP as report-only with Supabase and Turnstile allowlisted", () => {
    const csp = buildCspReportOnly();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://*.supabase.co");
    expect(csp).toContain("https://challenges.cloudflare.com");
    const headers = Object.fromEntries(securityHeaders().map((h) => [h.key, h.value]));
    expect(headers["Content-Security-Policy-Report-Only"]).toBe(csp);
    expect(headers["Content-Security-Policy"]).toBeUndefined();
  });
});
