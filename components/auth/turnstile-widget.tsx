"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import "@/components/checkout/turnstile-types";

/**
 * Reusable Cloudflare Turnstile widget (explicit render, interaction-only) —
 * same behaviour as the checkout widget, shared by `/login` (FR-8.2, T5.1).
 *
 * `onToken` reports the single-use token; bump `resetSignal` after a failed
 * attempt to clear it and re-render the widget for a fresh token.
 */
type TurnstileWidgetProps = {
  siteKey: string;
  onToken: (token: string) => void;
  /** Increment to reset the widget (e.g. after a rejected submission). */
  resetSignal?: number;
};

export function TurnstileWidget({ siteKey, onToken, resetSignal = 0 }: TurnstileWidgetProps) {
  const [loaded, setLoaded] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!loaded || !siteKey || widgetRef.current !== null) return;
    const container = containerRef.current;
    const turnstile = window.turnstile;
    if (!container || !turnstile) return;

    widgetRef.current = turnstile.render(container, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token: string) => onTokenRef.current(token),
      "expired-callback": () => onTokenRef.current(""),
      "error-callback": () => onTokenRef.current(""),
    });
  }, [loaded, siteKey]);

  useEffect(() => {
    return () => {
      const widgetId = widgetRef.current;
      if (widgetId && typeof window !== "undefined" && window.turnstile) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // Widget may already be gone.
        }
      }
      widgetRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (resetSignal === 0) return;
    const turnstile = typeof window !== "undefined" ? window.turnstile : undefined;
    if (!turnstile || !widgetRef.current) return;
    onTokenRef.current("");
    try {
      turnstile.reset(widgetRef.current);
    } catch {
      // The server asks for a fresh token on the next attempt anyway.
    }
  }, [resetSignal]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={() => setLoaded(true)}
      />
      {siteKey ? <div ref={containerRef} data-testid="turnstile-container" /> : null}
    </>
  );
}
