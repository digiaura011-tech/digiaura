/**
 * Product form validation (FR-6.5, plan.md M6 T6.7). Pure module (no
 * server-only imports): the client form and the server action share one
 * schema — same pattern as lib/validation/checkout.ts.
 *
 * The form has exactly the ten spec fields plus the Feature-as-Offer extras;
 * slug rules live in lib/validation/slug.ts so products and subcategories
 * can never drift apart.
 */
import { z } from "zod";
import { isRootSlug } from "@/lib/site";
import { slugSchema } from "@/lib/validation/slug";

/** The form saves either as a draft or published (archiving is a separate action). */
export const PRODUCT_FORM_STATUSES = ["draft", "published"] as const;
export type ProductFormStatus = (typeof PRODUCT_FORM_STATUSES)[number];

/** USD money: whole units + at most two decimals, exactly as displayed. */
const MONEY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
const MONEY_MESSAGE = "Enter an amount like 49 or 49.99 (maximum two decimals).";

export const TITLE_MAX = 120;
export const TAGLINE_MAX = 200;
export const DESCRIPTION_MAX = 20_000;

export const PRODUCT_MESSAGES = {
  notFound: "Product not found.",
  invalid: "Fix the highlighted fields.",
  categoryMismatch: "That subcategory does not belong to the selected main category.",
  notASubcategory: "Choose a subcategory — products cannot be assigned to a main category.",
  fileRequired: "Upload the deliverable file before publishing.",
  coverUploadInvalid: "That cover upload is no longer available — upload the image again.",
  coverTooLarge: "Cover images must be 8 MB or smaller.",
  coverInvalid: "The cover file is not a valid JPG, PNG or WebP image.",
  coverFailed: "The cover image could not be processed — try uploading it again.",
  fileUploadInvalid: "That file upload is no longer available — upload the file again.",
  fileTooLarge: "The deliverable file must be 50 MB or smaller.",
  fileEmpty: "The uploaded file is empty — try uploading it again.",
  fileMoveFailed: "The deliverable file could not be stored — try uploading it again.",
  featuredRace: "Another admin just featured a different product — try again.",
  slugTaken: "That slug is already used by another product — pick a different one.",
  generic: "Something went wrong. Please try again.",
  savedDraft: "Product saved as draft.",
  savedPublished: "Product published.",
} as const;

export const productSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title.")
      .max(TITLE_MAX, `Title must be ${TITLE_MAX} characters or fewer.`),
    slug: slugSchema,
    tagline: z
      .string()
      .trim()
      .min(1, "Enter a short description for the product card.")
      .max(TAGLINE_MAX, `Short description must be ${TAGLINE_MAX} characters or fewer.`),
    /** Markdown, rendered through the sanitizing renderer (FR-8.8). */
    description: z.string().max(DESCRIPTION_MAX, "Description is too long."),
    priceUsd: z.string().trim().regex(MONEY_PATTERN, MONEY_MESSAGE),
    compareAtUsd: z
      .union([z.literal(""), z.string().trim().regex(MONEY_PATTERN, MONEY_MESSAGE)])
      .optional(),
    rootSlug: z.string().refine(isRootSlug, "Choose a main category."),
    categoryId: z.uuid({ error: "Choose a subcategory." }),
    status: z.enum(PRODUCT_FORM_STATUSES, { error: "Choose a status." }),
    isFeaturedOffer: z.boolean(),
    /** New cover sitting in the staging prefix — processed at save time. */
    coverUploadPath: z
      .union([z.literal(""), z.null(), z.string().trim().max(300)])
      .optional(),
    /** New deliverable file sitting in the staging prefix. */
    fileUploadPath: z
      .union([z.literal(""), z.null(), z.string().trim().max(300)])
      .optional(),
    fileName: z
      .union([z.literal(""), z.null(), z.string().trim().max(200)])
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.compareAtUsd && Number(value.compareAtUsd) <= Number(value.priceUsd)) {
      ctx.addIssue({
        code: "custom",
        path: ["compareAtUsd"],
        message: "Compare-at price must be greater than the price.",
      });
    }
  });

export type ProductInput = z.infer<typeof productSchema>;

/** Flattened zod issues → `{ field: message }` for inline form errors. */
export function flattenProductErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

// ── List filters (FR-6.5 / FR-6.8 "View products" link) ──────────────────────

export const PRODUCT_LIST_STATUSES = ["draft", "published", "archived"] as const;
export type ProductListStatus = (typeof PRODUCT_LIST_STATUSES)[number];

export type ProductFilters = {
  categoryId: string | "all";
  status: ProductListStatus | "all";
};

// ── Root → subcategory dependency (AC-12) ────────────────────────────────────

export type SubcategoryOption = {
  id: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
};

/**
 * Subcategory options for the chosen root (FR-6.5 field 8 / AC-12): active
 * subcategories of that root only, plus the product's current subcategory
 * even if it was deactivated (so an edit never silently loses its row).
 * The server independently rejects a mismatched pair.
 */
export function subcategoriesForRoot<T extends SubcategoryOption>(
  categories: T[],
  rootSlug: string,
  currentId: string | null | undefined,
): T[] {
  const root = categories.find((row) => row.parent_id === null && row.slug === rootSlug);
  if (!root) return [];
  return categories.filter(
    (row) =>
      row.parent_id === root.id && (row.is_active || row.id === currentId),
  );
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `?category=<uuid>` / `?status=` from the query string — unknown → "all". */
export function parseProductFilters(input: {
  category?: string | string[];
  status?: string | string[];
}): ProductFilters {
  const first = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? (value[0] ?? "") : (value ?? "");

  const category = first(input.category);
  const status = first(input.status);
  return {
    categoryId: UUID_PATTERN.test(category) ? category : "all",
    status: (PRODUCT_LIST_STATUSES as readonly string[]).includes(status)
      ? (status as ProductListStatus)
      : "all",
  };
}
