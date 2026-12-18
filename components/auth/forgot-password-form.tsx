"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { requestPasswordReset } from "@/actions/auth";
import {
  errorClass,
  formErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  successClass,
} from "@/components/auth/form-fields";
import {
  PASSWORD_RESET_MESSAGES,
  flattenAuthFieldErrors,
  forgotPasswordSchema,
} from "@/lib/validation/auth";

/**
 * `/forgot-password` form (FR-8.2, T5.2). Starts the E5 recovery email; the
 * answer is identical whether or not the address has an account.
 */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldErrors(flattenAuthFieldErrors(parsed.error));
      return;
    }

    setPending(true);
    try {
      const result = await requestPasswordReset(parsed.data);
      if (result.ok) {
        setSent(true);
        setFieldErrors({});
        return;
      }
      setFieldErrors(result.fieldErrors ?? {});
      setFormError(result.message);
    } catch {
      setFormError(PASSWORD_RESET_MESSAGES.generic);
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <p className={successClass} role="status">
          {PASSWORD_RESET_MESSAGES.sent}
        </p>
        <p className="text-sm leading-relaxed text-stone-600">
          Open the link in that email to choose a new password. The link expires —
          if it has, request another one.
        </p>
        <Link
          href="/login"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError ? (
        <p className={formErrorClass} role="alert">
          {formError}
        </p>
      ) : null}

      <div>
        <label className={labelClass} htmlFor="reset-email">
          Email address
        </label>
        <input
          id="reset-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.email)}
        />
        {fieldErrors.email ? <p className={errorClass}>{fieldErrors.email}</p> : null}
      </div>

      <button type="submit" className={primaryButtonClass} disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>

      <p className="text-center text-sm text-stone-600">
        <Link
          href="/login"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
