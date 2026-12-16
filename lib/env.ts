import { z } from "zod";

/**
 * Environment schema for all 15 variables of specs.md §2.
 *
 * Required at boot (getEnv): Supabase URL + publishable key + secret key,
 * site URL, and the three server-only secrets (CRON_SECRET, OTP_HMAC_SECRET,
 * COOKIE_SECRET). Resend API key and Turnstile keys are required outside
 * local dev mode (EMAIL_DEV_MODE=true allows Resend to be omitted and
 * Turnstile test keys are acceptable locally). ADMIN_EMAILS and the Supabase
 * custom-SMTP credentials are validated when present; they are used by the
 * provisioning script / Supabase dashboard, never for runtime authorization.
 */

const optionalTrimmed = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "RESEND_SMTP_USERNAME",
  "RESEND_SMTP_PASSWORD",
  "ADMIN_EMAILS",
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "CRON_SECRET",
  "OTP_HMAC_SECRET",
  "COOKIE_SECRET",
  "EMAIL_DEV_MODE",
] as const;

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),

  NEXT_PUBLIC_SUPABASE_URL: z.url({
    protocol: /^https?$/,
    error: "must be an http(s) URL",
  }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),

  RESEND_API_KEY: optionalTrimmed,
  RESEND_FROM_EMAIL: z
    .string()
    .trim()
    .min(3)
    .default("DG AURA <orders@digiaura.digital>"),
  RESEND_SMTP_USERNAME: optionalTrimmed,
  RESEND_SMTP_PASSWORD: optionalTrimmed,

  ADMIN_EMAILS: z.string().default(""),

  NEXT_PUBLIC_SITE_URL: z.url({
    protocol: /^https?$/,
    error: "must be an http(s) URL",
  }),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalTrimmed,
  TURNSTILE_SECRET_KEY: optionalTrimmed,

  CRON_SECRET: z.string().min(32, "must be at least 32 characters"),
  OTP_HMAC_SECRET: z.string().min(32, "must be at least 32 characters"),
  COOKIE_SECRET: z.string().min(32, "must be at least 32 characters"),

  EMAIL_DEV_MODE: z.enum(["true", "false"]).default("false"),
});

export const envSchema = baseEnvSchema.superRefine((value, ctx) => {
  const isProduction = value.NODE_ENV === "production";

  if (isProduction && value.EMAIL_DEV_MODE === "true") {
    ctx.addIssue({
      code: "custom",
      path: ["EMAIL_DEV_MODE"],
      message: "must be false in production",
    });
  }

  if (value.EMAIL_DEV_MODE !== "true" && !value.RESEND_API_KEY) {
    ctx.addIssue({
      code: "custom",
      path: ["RESEND_API_KEY"],
      message: "is required unless EMAIL_DEV_MODE=true",
    });
  }

  if (isProduction) {
    if (!value.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_TURNSTILE_SITE_KEY"],
        message: "is required in production",
      });
    }
    if (!value.TURNSTILE_SECRET_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["TURNSTILE_SECRET_KEY"],
        message: "is required in production",
      });
    }
  }

  const adminEmails = value.ADMIN_EMAILS.split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  if (adminEmails.some((email) => !emailPattern.test(email))) {
    ctx.addIssue({
      code: "custom",
      path: ["ADMIN_EMAILS"],
      message: "must be a comma-separated list of valid email addresses",
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    // Never include raw values — only variable names and validation messages.
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

let cachedEnv: Env | undefined;

/** Validates the environment once per server process (called at boot). */
export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = undefined;
}
