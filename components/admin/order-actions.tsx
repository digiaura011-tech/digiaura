"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  approveOrder,
  rejectOrder,
  resendDeliveryEmail,
} from "@/actions/admin/review";
import {
  errorClass,
  labelClass,
  successClass,
} from "@/components/auth/form-fields";

/**
 * Approve / Reject / Resend controls on the order detail page (FR-6.4,
 * T6.6). The server actions re-check role + aal2 and perform the
 * conditional `pending → …` update (S5); a conflict ("already reviewed")
 * comes back as an error message and `router.refresh()` shows the real
 * state. The reject reason modal is required before Reject submits.
 */
type OrderReviewActionsProps = {
  orderId: string;
  status: string;
};

type Message = { ok: boolean; text: string };

export function OrderReviewActions({ orderId, status }: OrderReviewActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<"approve" | "reject" | "resend" | null>(null);
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<Message | null>(null);

  async function run(kind: "approve" | "reject" | "resend") {
    if (pending) return;
    setMessage(null);
    setPending(kind);
    try {
      const result =
        kind === "approve"
          ? await approveOrder({ orderId })
          : kind === "reject"
            ? await rejectOrder({ orderId, reason })
            : await resendDeliveryEmail({ orderId });
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) {
        setShowReject(false);
        setReason("");
        router.refresh();
      }
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setPending(null);
    }
  }

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("reject");
  }

  if (status !== "pending" && status !== "approved") {
    // awaiting_payment (nothing to review yet) or rejected (decision made).
    return message ? (
      <p className={message.ok ? successClass : errorClass} role="status">
        {message.text}
      </p>
    ) : null;
  }

  return (
    <div className="space-y-3">
      {message ? (
        <p className={message.ok ? successClass : errorClass} role="status">
          {message.text}
        </p>
      ) : null}

      {status === "pending" ? (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void run("approve")}
            disabled={pending !== null}
            className="inline-flex items-center justify-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-emerald-400"
          >
            {pending === "approve" ? "Approving…" : "Approve payment"}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowReject((open) => !open);
              setMessage(null);
            }}
            disabled={pending !== null}
            className="inline-flex items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Reject…
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void run("resend")}
          disabled={pending !== null}
          className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === "resend" ? "Sending…" : "Resend delivery email"}
        </button>
      )}

      {showReject && status === "pending" ? (
        <form onSubmit={handleRejectSubmit} className="space-y-3" noValidate>
          <div>
            <label htmlFor="reject-reason" className={labelClass}>
              Reason for rejection (required)
            </label>
            <textarea
              id="reject-reason"
              name="reason"
              rows={3}
              maxLength={500}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Transaction ID does not match our bank statement."
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10"
            />
            <p className="mt-1 text-xs text-stone-500">{reason.length}/500</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={pending !== null}
              className="inline-flex items-center justify-center rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-red-400"
            >
              {pending === "reject" ? "Rejecting…" : "Confirm rejection"}
            </button>
            <button
              type="button"
              onClick={() => setShowReject(false)}
              disabled={pending !== null}
              className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
