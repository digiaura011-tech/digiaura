import { z } from "zod";

/**
 * Account-area validation (FR-8.2 / FR-5.6, T5.1/T5.2/T5.6). Pure module (no
 * server-only imports) so the client forms and the server actions share one
 * schema, exactly like `lib/validation/checkout.ts`.
 */

export const authEmailField = z
  .string()
  .trim()
  .max(254, "Email address is too long.")
  .pipe(z.email({ error: "Enter a valid email address." }))
  .transform((value) => value.toLowerCase());

export const authPasswordField = z
  .string()
  .min(1, "Enter your password.")
  .max(200, "Password is too long.");

/** New passwords share the checkout rule: at least 8 characters (FR-4.5). */
export const newPasswordField = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200, "Password is too long.");

export const loginSchema = z.object({
  email: authEmailField,
  password: authPasswordField,
  turnstileToken: z
    .string()
    .trim()
    .min(1, "Complete the security check and try again."),
  /** Local, absolute-path redirect only (`/account`, `/checkout/slug`, …). */
  next: z
    .string()
    .trim()
    .max(400, "Invalid destination.")
    .refine(
      (value) =>
        value === "" ||
        (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")),
      "Invalid destination.",
    )
    .optional(),
});

export const forgotPasswordSchema = z.object({
  email: authEmailField,
});

export const resetPasswordSchema = z.object({
  password: newPasswordField,
  /** PKCE `?code=` from the recovery link (exchanged server-side, T5.2). */
  code: z.string().trim().max(500, "Invalid reset link.").optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: authPasswordField,
  newPassword: newPasswordField,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** First error message per top-level field, for inline form errors. */
export function flattenAuthFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}

export const LOGIN_MESSAGES = {
  invalid: "Enter a valid email address and password.",
  turnstile: "The security check failed. Please try again.",
  rateLimited: "Too many attempts. Please wait a few minutes and try again.",
  credentials: "Incorrect email or password.",
  generic: "Something went wrong. Please try again.",
} as const;

export const PASSWORD_RESET_MESSAGES = {
  // Always the same answer — never reveal whether an address has an account.
  sent: "If an account exists for that email, a reset link is on its way.",
  linkInvalid:
    "This reset link has expired or was already used. Request a new one and try again.",
  generic: "Something went wrong. Please try again.",
} as const;

export const PASSWORD_CHANGE_MESSAGES = {
  wrongCurrent: "Your current password is incorrect.",
  sameAsCurrent: "Choose a password different from your current one.",
  generic: "Something went wrong. Please try again.",
} as const;
