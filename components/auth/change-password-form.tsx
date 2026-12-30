"use client";

import { useState, type FormEvent } from "react";
import { changePassword } from "@/actions/auth";
import {
  errorClass,
  formErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  successClass,
} from "@/components/auth/store-form-styles";
import {
  PASSWORD_CHANGE_MESSAGES,
  changePasswordSchema,
  flattenAuthFieldErrors,
} from "@/lib/validation/auth";

/**
 * Account settings → change password (FR-5.6, T5.6). The current password is
 * required; accounts without one recover through `/forgot-password`.
 */
export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setSaved(false);

    if (newPassword !== confirm) {
      setFieldErrors({ confirm: "Passwords do not match." });
      return;
    }

    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setFieldErrors(flattenAuthFieldErrors(parsed.error));
      return;
    }

    setPending(true);
    try {
      const result = await changePassword(parsed.data);
      if (result.ok) {
        setSaved(true);
        setFieldErrors({});
        setCurrentPassword("");
        setNewPassword("");
        setConfirm("");
        return;
      }
      setFieldErrors(result.fieldErrors ?? {});
      setFormError(result.message);
    } catch {
      setFormError(PASSWORD_CHANGE_MESSAGES.generic);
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
      {saved ? (
        <p className={successClass} role="status">
          Your password has been updated.
        </p>
      ) : null}

      <div>
        <label className={labelClass} htmlFor="current-password">
          Current password
        </label>
        <input
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.currentPassword)}
        />
        {fieldErrors.currentPassword ? (
          <p className={errorClass}>{fieldErrors.currentPassword}</p>
        ) : null}
      </div>

      <div>
        <label className={labelClass} htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          className={inputClass}
          aria-invalid={Boolean(fieldErrors.newPassword)}
        />
        {fieldErrors.newPassword ? (
          <p className={errorClass}>{fieldErrors.newPassword}</p>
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
        {pending ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
