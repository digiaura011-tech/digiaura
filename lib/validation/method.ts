/**
 * Payment-method validation (FR-6.7, plan.md M6 T6.9). Pure module: the
 * client form and the server action share one schema. The table has no
 * unique constraints (methods are display rows), so validation is about
 * bounds only — `active` drives the checkout list and the zero-active banner.
 */
import { z } from "zod";

export const METHOD_NAME_MAX = 100;
export const METHOD_INSTRUCTIONS_MAX = 5000;

export const METHOD_MESSAGES = {
  notFound: "Payment method not found.",
  invalid: "Fix the highlighted fields.",
  logoUploadInvalid: "That logo upload is no longer available — upload the image again.",
  logoTooLarge: "Logo images must be 8 MB or smaller.",
  logoInvalid: "The logo file is not a valid JPG, PNG or WebP image.",
  logoFailed: "The logo could not be processed — try uploading it again.",
  hasOrders: (name: string, count: number) =>
    `${count} order${count === 1 ? "" : "s"} still reference “${name}”. Deactivate it instead — delete is blocked while orders exist.`,
  deleteBlocked: (name: string) =>
    `Orders now reference “${name}” — deactivate it instead of deleting.`,
  generic: "Something went wrong. Please try again.",
  created: "Payment method created.",
  updated: "Payment method updated.",
  deleted: "Payment method deleted.",
} as const;

export const methodSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(METHOD_NAME_MAX, `Name must be ${METHOD_NAME_MAX} characters or fewer.`),
  instructions: z
    .string()
    .trim()
    .min(1, "Enter the payment instructions customers will follow.")
    .max(METHOD_INSTRUCTIONS_MAX, `Instructions must be ${METHOD_INSTRUCTIONS_MAX} characters or fewer.`),
  sortOrder: z.coerce
    .number({ error: "Enter a sort order." })
    .int("Sort order must be a whole number.")
    .min(0, "Sort order must be 0 or more.")
    .max(9999, "Sort order must be 9999 or fewer."),
  active: z.boolean({ error: "Active flag is required." }),
  /** New logo sitting in the staging prefix — processed at save time. */
  logoUploadPath: z
    .union([z.literal(""), z.null(), z.string().trim().max(300)])
    .optional(),
  /** Explicitly drop the current logo (only when no new one was uploaded). */
  removeLogo: z.boolean().optional(),
});

export type MethodInput = z.infer<typeof methodSchema>;

/** Flattened zod issues → `{ field: message }` for inline form errors. */
export function flattenMethodErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}
