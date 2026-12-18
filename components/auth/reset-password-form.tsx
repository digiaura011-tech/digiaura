"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { resetPassword } from "@/actions/auth";
import {
  errorClass,
  formErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/auth/form-fields";
import {
  PASSWORD_RESET_MESSAGES,
  flattenAuthFieldErrors,
  resetPasswordSchema,
} from "@/lib/validation/auth";

/**
 * `/reset-password` form (FR-8.2, T5.2). The `code` from the recovery link is
 * exchanged server-side together with the new password (PKCE, `@supabase/ssr`
 * verifier cookie); with neither code nor session the link is treated as spent.
 */
type ResetPasswordFormProps = {
  code?: string;
};

export function ResetPasswordForm({ code }: ResetPasswordFormProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    if (password !== confirm) {
      setFieldErrors({ confirm: "Passwords do not match." });
      return;
    }

    const parsed = resetPasswordSchema.safeParse({ password, code });
    if (!parsed.success) {
      setFieldErrors(flattenAuthFieldErrors(parsed.error));
      return;
    }

    setPending(true);
    try {
      const result = await resetPassword(parsed.data);
      if (result.ok) {
        window.location.assign(result.redirect);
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

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError ? (
        <p className={formErrorClass} role="alert">
          {formError}
        </p>
      ) : null}

      <div>
        <label className={labelClass} htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.password)}
        />
        {fieldErrors.password ? (
          <p className={errorClass}>{fieldErrors.password}</p>
        ) : null}
      </div>

      <div>
        <label className={labelClass} htmlFor="confirm-password">
          Confirm new password
        </label>
        <input
          id="confirm-password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.confirm)}
        />
        {fieldErrors.confirm ? (
          <p className={errorClass}>{fieldErrors.confirm}</p>
        ) : null}
      </div>

      <button type="submit" className={primaryButtonClass} disabled={pending}>
        {pending ? "Saving…" : "Set new password"}
      </button>

      <p className="text-center text-sm text-stone-600">
        <Link
          href="/forgot-password"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Request a new link
        </Link>
      </p>
    </form>
  );
}
