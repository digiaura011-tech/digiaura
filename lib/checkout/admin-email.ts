/**
 * Pure admin-email allowlist helpers (FR-4.5, FR-8.6).
 * `ADMIN_EMAILS` is only a provisioning allowlist / checkout block input —
 * never an authorization input. Authorization always uses app_metadata.role
 * in lib/auth/authorization.ts.
 */

export function parseAdminEmails(csv: string | undefined | null): string[] {
  return (csv ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

export function isAllowlistedAdminEmail(
  email: string,
  csv: string | undefined | null,
): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return parseAdminEmails(csv).includes(normalized);
}
