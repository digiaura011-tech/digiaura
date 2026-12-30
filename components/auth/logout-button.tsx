"use client";

import { useState, type ReactNode } from "react";
import { logout } from "@/actions/auth";
import { secondaryButtonClass } from "@/components/auth/store-form-styles";

/** Sign out (FR-5.6) — the action clears the session and reports the target. */
type LogoutButtonProps = {
  /** Presentation only: button classes and an optional leading icon. */
  className?: string;
  icon?: ReactNode;
};

export function LogoutButton({ className = secondaryButtonClass, icon }: LogoutButtonProps = {}) {
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    if (pending) return;
    setPending(true);
    try {
      const result = await logout();
      window.location.assign(result.redirect);
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={pending}
      className={className}
    >
      {icon}
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
