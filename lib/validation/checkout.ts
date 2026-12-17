import { z } from "zod";

/**
 * Checkout form validation (FR-4 Section C, T3.4). Pure module (no server-only
 * imports) so both the client and server actions/tests share the same schema.
 */

const emailField = z
  .string()
  .trim()
  .max(254, "Email address is too long.")
  .pipe(z.email({ error: "Enter a valid email address." }))
  .transform((value) => value.toLowerCase());

const phoneField = z
  .string()
  .trim()
  .max(24, "Phone number is too long.")
  .refine((value) => {
    if (!/^\+?[0-9\s\-().]+$/.test(value)) return false;
    const digits = value.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }, "Enter a valid phone number in international format (e.g. +1 555 010 1234).");

/**
 * Password is optional for existing accounts (FR-4.5: accounts that already
 * exist are signed in via the verified OTP without a password). When supplied
 * it must be at least 8 characters. The server additionally requires a valid
 * password when the email has no account yet.
 */
export const checkoutPasswordField = z
  .string()
  .max(200, "Password is too long.")
  .refine(
    (value) => value === "" || value.length >= 8,
    "Password must be at least 8 characters.",
  );

/** Basic contact fields — also the prerequisite for requesting an OTP (FR-4.6). */
export const checkoutContactSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Full name is too long."),
  email: emailField,
  phone: phoneField,
});

export const checkoutSubmitSchema = checkoutContactSchema.extend({
  password: checkoutPasswordField,
  transactionId: z
    .string()
    .trim()
    .min(4, "Transaction / reference ID must be at least 4 characters.")
    .max(120, "Transaction / reference ID is too long."),
  paymentMethodId: z.uuid({ error: "Select a payment method." }),
  screenshotPath: z
    .string()
    .trim()
    .min(1, "Upload your payment screenshot.")
    .max(200, "Invalid screenshot path."),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code."),
  turnstileToken: z
    .string()
    .trim()
    .min(1, "Complete the security check and try again."),
  terms: z.literal(true, {
    error: "You must agree to the Terms of Service, Privacy Policy and Refund Policy.",
  }),
});

export type CheckoutContactInput = z.infer<typeof checkoutContactSchema>;
export type CheckoutSubmitInput = z.infer<typeof checkoutSubmitSchema>;

/** First error message per top-level field, for inline form errors. */
export function flattenFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}

export const TERMS_CHECKBOX_LABEL =
  "I agree to the Terms of Service, Privacy Policy and Refund Policy";

export const ADMIN_EMAIL_BLOCK_MESSAGE =
  "Please contact support to purchase with this email.";
