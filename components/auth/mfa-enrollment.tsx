"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  formErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/auth/form-fields";
import { createClient } from "@/lib/supabase/client";

/**
 * TOTP enrollment + verification widget for `/admin/mfa` (FR-6.1/FR-6.2,
 * T6.2). Runs entirely in the browser so `mfa.verify()` persists the new
 * aal2 session to the Supabase SSR cookies; the next request to /admin then
 * passes both the proxy and requireAdmin().
 *
 * mode="enroll"  — drop stale half-finished factors, enroll a fresh one,
 *                  show the QR code + manual-entry secret, then verify.
 * mode="verify"  — a verified factor already exists (session is aal1 on a
 *                  new device): just challenge + verify with the current code.
 */
type MfaEnrollmentProps = {
  mode: "enroll" | "verify";
};

/** Result of one Supabase TOTP enrollment, shared across effect runs. */
type Enrollment = {
  factorId: string;
  qrCode: string;
  secret: string;
};

const CODE_PATTERN = /^\d{6}$/;

export function MfaEnrollment({ mode }: MfaEnrollmentProps) {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(mode === "enroll");
  const [pending, setPending] = useState(false);
  // StrictMode (dev) runs this effect twice: run #1 starts the enrollment and
  // its cleanup flips `cancelled`; run #2 would hit a "started" guard and do
  // nothing — so the response arrives with every run cancelled and the QR
  // never renders (stuck on "Preparing…"). Share one enrollment promise
  // across runs instead: exactly one enroll() request, and whichever run is
  // still live applies the result.
  const enrollPromiseRef = useRef<Promise<Enrollment> | null>(null);

  useEffect(() => {
    if (mode !== "enroll") return;

    let cancelled = false;
    (async () => {
      try {
        if (!enrollPromiseRef.current) {
          enrollPromiseRef.current = (async (): Promise<Enrollment> => {
            const supabase = createClient();
            // Remove any half-finished enrollment from a previous visit so the
            // user always scans exactly one fresh QR code.
            const { data: listed } = await supabase.auth.mfa.listFactors();
            for (const factor of listed?.all ?? []) {
              if (
                factor.factor_type === "totp" &&
                factor.status === "unverified"
              ) {
                await supabase.auth.mfa.unenroll({ factorId: factor.id });
              }
            }
            const { data, error } = await supabase.auth.mfa.enroll({
              factorType: "totp",
              friendlyName: "Authenticator app",
              issuer: "DG AURA",
            });
            if (error) throw error;
            return {
              factorId: data.id,
              qrCode: data.totp.qr_code,
              secret: data.totp.secret,
            };
          })();
        }
        const enrollment = await enrollPromiseRef.current;
        if (cancelled) return;
        setFactorId(enrollment.factorId);
        // supabase-js already returns `totp.qr_code` as a complete data URL
        // (`data:image/svg+xml;utf-8,<svg…>`). Prepending the prefix again
        // produced a double-wrapped URL and a broken image in the browser.
        setQrDataUrl(enrollment.qrCode);
        setSecret(enrollment.secret);
      } catch {
        if (!cancelled) {
          setFormError("Could not start enrollment. Please try again.");
        }
      } finally {
        if (!cancelled) setPreparing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    const trimmed = code.trim();
    if (!CODE_PATTERN.test(trimmed)) {
      setFormError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    if (!factorId) {
      setFormError(preparing ? "One moment…" : "Enrollment could not start — reload the page.");
      return;
    }

    setPending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: trimmed,
      });
      if (error) throw error;
      // Session is aal2 now — client transition into the admin area.
      router.push("/admin");
    } catch {
      setFormError(
        "That code was not accepted. Check your authenticator app and try again.",
      );
      setCode("");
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

      {mode === "enroll" ? (
        preparing ? (
          <p className="text-sm text-stone-600" role="status">
            Preparing your authenticator setup…
          </p>
        ) : qrDataUrl ? (
          <div className="space-y-3">
            {/* QR data URL comes from Supabase Auth (data:image/svg+xml). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="QR code for your authenticator app"
              className="mx-auto h-44 w-44 rounded-xl border border-stone-200 bg-white p-2"
            />
            <div>
              <label className={labelClass} htmlFor="mfa-secret">
                Or enter this key manually
              </label>
              <input
                id="mfa-secret"
                name="secret"
                type="text"
                readOnly
                value={secret ?? ""}
                className={inputClass}
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          </div>
        ) : (
          <p className={formErrorClass} role="alert">
            Could not start enrollment. Reload the page to try again.
          </p>
        )
      ) : null}

      <div>
        <label className={labelClass} htmlFor="mfa-code">
          6-digit code
        </label>
        <input
          id="mfa-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className={inputClass}
          placeholder="123456"
        />
      </div>

      <button
        type="submit"
        className={primaryButtonClass}
        disabled={pending || preparing || !factorId}
      >
        {pending
          ? "Verifying…"
          : mode === "enroll"
            ? "Verify and enable"
            : "Verify"}
      </button>
    </form>
  );
}
