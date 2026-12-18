"use client";

import { useState } from "react";
import { logout } from "@/actions/auth";
import { secondaryButtonClass } from "@/components/auth/form-fields";

/** Sign out (FR-5.6) — the action clears the session and reports the target. */
export function LogoutButton() {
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
      className={secondaryButtonClass}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
