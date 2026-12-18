/**
 * Post-login redirect safety (FR-8.2 / FR-8.5). Pure module so both the login
 * action and its unit tests use the same rule: only same-origin, absolute-path
 * destinations — never `//evil.example` (protocol-relative) or backslash
 * tricks that some browsers normalize to a different origin.
 */

export function isSafeRedirectPath(value: string | null | undefined): value is string {
  if (!value) return false;
  if (typeof value !== "string") return false;
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.startsWith("/\\")) return false;
  if (value.includes("\\")) return false;
  if (value.length > 400) return false;
  return true;
}

/** Safe destination or fallback (`/account`). */
export function safeRedirectPath(
  value: string | null | undefined,
  fallback = "/account",
): string {
  return isSafeRedirectPath(value) ? (value as string) : fallback;
}
