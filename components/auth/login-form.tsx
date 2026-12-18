"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { login } from "@/actions/auth";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import {
  errorClass,
  formErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/auth/form-fields";
import {
  LOGIN_MESSAGES,
  flattenAuthFieldErrors,
  loginSchema,
} from "@/lib/validation/auth";

/**
 * `/login` form (FR-8.2, T5.1): email + password + Turnstile. The server
 * enforces the DB-backed per-IP limit; a rejected attempt resets the widget so
 * the next submit carries a fresh single-use token.
 */
type LoginFormProps = {
  turnstileSiteKey: string;
  next?: string;
};

export function LoginForm({ turnstileSiteKey, next }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    const parsed = loginSchema.safeParse({
      email,
      password,
      turnstileToken: turnstileToken || "missing",
      next: next ?? "",
    });
    if (!parsed.success) {
      const errors = flattenAuthFieldErrors(parsed.error);
      setFieldErrors(errors);
      if (errors.form) setFormError(errors.form);
      if (errors.turnstileToken) setFormError(errors.turnstileToken);
      return;
    }

    setPending(true);
    try {
      const result = await login(parsed.data);
      if (result.ok) {
        window.location.assign(result.redirect);
        return;
      }
      setFieldErrors(result.fieldErrors ?? {});
      setFormError(result.message);
      setResetSignal((value) => value + 1);
    } catch {
      setFormError(LOGIN_MESSAGES.generic);
      setResetSignal((value) => value + 1);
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
        <label className={labelClass} htmlFor="login-email">
          Email address
        </label>
        <input
          id="login-email"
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

      <div>
        <label className={labelClass} htmlFor="login-password">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.password)}
        />
        {fieldErrors.password ? (
          <p className={errorClass}>{fieldErrors.password}</p>
        ) : null}
      </div>

      <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} resetSignal={resetSignal} />
      {fieldErrors.turnstileToken ? (
        <p className={errorClass}>{fieldErrors.turnstileToken}</p>
      ) : null}

      <button type="submit" className={primaryButtonClass} disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>

      <p className="text-center text-sm text-stone-600">
        <Link
          href="/forgot-password"
          className="font-medium text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
        >
          Forgot your password?
        </Link>
      </p>
    </form>
  );
}
