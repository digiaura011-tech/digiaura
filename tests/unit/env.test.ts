import { describe, expect, it } from "vitest";
import { ENV_KEYS, envSchema, parseEnv } from "@/lib/env";

const requiredSecrets = {
  CRON_SECRET: "c".repeat(48),
  OTP_HMAC_SECRET: "o".repeat(48),
  COOKIE_SECRET: "k".repeat(48),
};

const productionEnv: Record<string, string> = {
  NODE_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  RESEND_API_KEY: "re_test_key",
  RESEND_FROM_EMAIL: "DG AURA <orders@digiaura.digital>",
  RESEND_SMTP_USERNAME: "smtp-user",
  RESEND_SMTP_PASSWORD: "smtp-pass",
  ADMIN_EMAILS: "owner@example.com, ops@example.com",
  NEXT_PUBLIC_SITE_URL: "https://digiaura.digital",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "turnstile-site-key",
  TURNSTILE_SECRET_KEY: "turnstile-secret-key",
  ...requiredSecrets,
  EMAIL_DEV_MODE: "false",
};

const localDevEnv: Record<string, string> = {
  NODE_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "local-service-key",
  RESEND_FROM_EMAIL: "DG AURA <orders@digiaura.digital>",
  ADMIN_EMAILS: "",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  ...requiredSecrets,
  EMAIL_DEV_MODE: "true",
};

describe("env schema", () => {
  it("covers all 15 variables from specs.md §2", () => {
    expect([...ENV_KEYS].sort()).toEqual(
      [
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
      ].sort(),
    );
    expect(ENV_KEYS).toHaveLength(15);
    const shape = (envSchema as unknown as { shape: Record<string, unknown> }).shape;
    // NODE_ENV is runtime context, not one of the 15 documented variables.
    expect(Object.keys(shape).filter((key) => key !== "NODE_ENV").sort()).toEqual([...ENV_KEYS].sort());
  });

  it("parses a complete production configuration", () => {
    const env = parseEnv(productionEnv);
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://example.supabase.co");
    expect(env.EMAIL_DEV_MODE).toBe("false");
    expect(env.ADMIN_EMAILS).toBe("owner@example.com, ops@example.com");
  });

  it("allows local dev mode without Resend or Turnstile keys", () => {
    const env = parseEnv(localDevEnv);
    expect(env.EMAIL_DEV_MODE).toBe("true");
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    expect(env.TURNSTILE_SECRET_KEY).toBeUndefined();
  });

  it("treats empty optional variables as absent", () => {
    const env = parseEnv({
      ...productionEnv,
      RESEND_SMTP_USERNAME: "",
      RESEND_SMTP_PASSWORD: "   ",
    });
    expect(env.RESEND_SMTP_USERNAME).toBeUndefined();
    expect(env.RESEND_SMTP_PASSWORD).toBeUndefined();
  });

  it.each([
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SITE_URL",
    "CRON_SECRET",
    "OTP_HMAC_SECRET",
    "COOKIE_SECRET",
  ])("rejects missing required variable %s", (key) => {
    const raw = { ...productionEnv };
    delete raw[key];
    expect(() => parseEnv(raw)).toThrow(new RegExp(key));
  });

  it("rejects secrets shorter than 32 characters", () => {
    expect(() => parseEnv({ ...productionEnv, CRON_SECRET: "short" })).toThrow(/CRON_SECRET/);
    expect(() => parseEnv({ ...productionEnv, OTP_HMAC_SECRET: "short" })).toThrow(/OTP_HMAC_SECRET/);
    expect(() => parseEnv({ ...productionEnv, COOKIE_SECRET: "short" })).toThrow(/COOKIE_SECRET/);
  });

  it("rejects an invalid EMAIL_DEV_MODE value", () => {
    expect(() => parseEnv({ ...productionEnv, EMAIL_DEV_MODE: "yes" })).toThrow(/EMAIL_DEV_MODE/);
  });

  it("requires RESEND_API_KEY unless EMAIL_DEV_MODE=true", () => {
    const raw = { ...productionEnv };
    delete raw.RESEND_API_KEY;
    expect(() => parseEnv(raw)).toThrow(/RESEND_API_KEY/);
  });

  it("rejects EMAIL_DEV_MODE=true in production", () => {
    const raw = {
      ...productionEnv,
      EMAIL_DEV_MODE: "true",
    };
    expect(() => parseEnv(raw)).toThrow(/EMAIL_DEV_MODE/);
  });

  it.each(["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"])(
    "requires %s in production",
    (key) => {
      const raw = { ...productionEnv };
      delete raw[key];
      expect(() => parseEnv(raw)).toThrow(new RegExp(key));
    },
  );

  it("validates ADMIN_EMAILS as a comma-separated email list", () => {
    expect(() => parseEnv({ ...productionEnv, ADMIN_EMAILS: "not-an-email" })).toThrow(
      /ADMIN_EMAILS/,
    );
    expect(() => parseEnv({ ...productionEnv, ADMIN_EMAILS: "ok@example.com, bad" })).toThrow(
      /ADMIN_EMAILS/,
    );
  });

  it("does not leak raw secret values in error messages", () => {
    const secret = "short-secret-value"; // under the 32-char minimum, must be rejected
    try {
      parseEnv({ ...productionEnv, OTP_HMAC_SECRET: secret });
      throw new Error("expected parseEnv to throw");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).toContain("OTP_HMAC_SECRET");
      expect(message).not.toContain(secret);
    }
  });
});
