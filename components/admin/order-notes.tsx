"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { saveAdminNotes } from "@/actions/admin/review";
import {
  errorClass,
  labelClass,
  primaryButtonClass,
  successClass,
} from "@/components/auth/form-fields";

/**
 * Admin notes editor on the order detail page (FR-6.4, T6.5). Server
 * action re-checks role + aal2; on success the router refreshes so the
 * server-rendered value below matches what was saved.
 */
const NOTES_MAX = 2000;

type OrderNotesProps = {
  orderId: string;
  initialNotes: string | null;
};

export function OrderNotes({ orderId, initialNotes }: OrderNotesProps) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);
    setPending(true);
    try {
      const result = await saveAdminNotes({ orderId, notes });
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) router.refresh();
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <div>
        <label htmlFor="admin-notes" className={labelClass}>
          Admin notes
        </label>
        <textarea
          id="admin-notes"
          name="notes"
          rows={4}
          maxLength={NOTES_MAX}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Internal notes — never shown to the customer."
          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
        />
        <p className="mt-1 text-xs text-stone-500">{notes.length}/{NOTES_MAX}</p>
      </div>

      {message ? (
        <p className={message.ok ? successClass : errorClass} role="status">
          {message.text}
        </p>
      ) : null}

      <button type="submit" className={primaryButtonClass} disabled={pending}>
        {pending ? "Saving…" : "Save notes"}
      </button>
    </form>
  );
}
