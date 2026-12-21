/**
 * Shared slug rules for products and subcategories (FR-6.5 / FR-6.8).
 *
 * Pure module (no server-only imports): the admin forms generate slugs
 * client-side from titles/names while the server actions re-validate with
 * the exact same regex the database enforces:
 *   categories.slug  ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'  (0001_schema.sql)
 */
import { z } from "zod";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 200;
/** Base slugs are capped so a numeric suffix still fits comfortably. */
export const SLUG_BASE_MAX = 160;

export const SLUG_INVALID_MESSAGE =
  "Use lowercase letters, numbers and hyphens only (e.g. my-product-2).";

/** zod field: trimmed, lowercased, then the DB's exact pattern. */
export const slugSchema = z
  .string()
  .trim()
  .max(SLUG_MAX, "Slug is too long.")
  .transform((value) => value.toLowerCase())
  .pipe(z.string().regex(SLUG_PATTERN, SLUG_INVALID_MESSAGE));

/**
 * URL-safe slug from a title or category name; falls back to `fallback`
 * when nothing usable remains (e.g. a title of "???").
 */
export function slugify(input: string, fallback = "item"): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_BASE_MAX)
    .replace(/-+$/, "");
  return slug.length > 0 ? slug : fallback;
}

/** `slug` for n ≤ 1, then `slug-2`, `slug-3`, … (FR-6.5 collision suffix). */
export function slugWithSuffix(base: string, n: number): string {
  return n <= 1 ? base : `${base}-${n}`;
}

/**
 * First free candidate given the slugs already taken. Callers re-check in a
 * loop because the taken set can change between queries (races).
 */
export function nextFreeSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(slugWithSuffix(base, n))) n += 1;
  return slugWithSuffix(base, n);
}
