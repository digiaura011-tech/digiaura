/**
 * Subcategory validation (FR-6.8, plan.md M6 T6.8). Pure module: the client
 * form and the server action share one schema. The rules mirror the database
 * (`categories` checks + `categories_guard` trigger): name required/unique
 * within its root, globally unique slug with the shared pattern, bounded
 * sort order, boolean active flag — roots themselves are never edited here.
 */
import { z } from "zod";
import { slugSchema } from "@/lib/validation/slug";

export const CATEGORY_NAME_MAX = 100;
export const CATEGORY_DESCRIPTION_MAX = 1000;

export const CATEGORY_MESSAGES = {
  notFound: "Category not found.",
  invalid: "Fix the highlighted fields.",
  notARoot: "Choose one of the two main categories.",
  notASubcategory:
    "The two main categories are fixed in v1 — only subcategories can be changed.",
  nameTaken: "A subcategory with that name already exists in this category.",
  slugTaken: "That slug is already used — pick a different one.",
  hasProducts: (name: string, count: number) =>
    `${count} product${count === 1 ? "" : "s"} still use “${name}”. Reassign them first — delete is blocked while products reference it.`,
  deleteBlocked: (name: string) =>
    `Products now reference “${name}” — reassign them first, then delete.`,
  generic: "Something went wrong. Please try again.",
  created: "Subcategory created.",
  updated: "Subcategory updated.",
  deleted: "Subcategory deleted.",
} as const;

export const categorySchema = z.object({
  /** The fixed root this subcategory hangs under. */
  parentId: z.uuid({ error: "Choose a main category." }),
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(CATEGORY_NAME_MAX, `Name must be ${CATEGORY_NAME_MAX} characters or fewer.`),
  slug: slugSchema,
  description: z.string().trim().max(CATEGORY_DESCRIPTION_MAX, "Description is too long."),
  sortOrder: z.coerce
    .number({ error: "Enter a sort order." })
    .int("Sort order must be a whole number.")
    .min(0, "Sort order must be 0 or more.")
    .max(9999, "Sort order must be 9999 or fewer."),
  isActive: z.boolean({ error: "Active flag is required." }),
});

export type CategoryInput = z.infer<typeof categorySchema>;

/** Flattened zod issues → `{ field: message }` for inline form errors. */
export function flattenCategoryErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}
