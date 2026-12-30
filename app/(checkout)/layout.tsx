import Link from "next/link";
import type { ReactNode } from "react";
import { LockIcon, MailIcon } from "@/components/ui/icons";
import { SITE_NAME, SUPPORT_EMAIL } from "@/lib/site";

/**
 * Checkout layout (UI redesign): logo + "Secure checkout" and support only, so
 * the buyer is not distracted. Route group only — the URL stays
 * /checkout/[slug]; the page, its data reads and the client flow are the same.
 */
export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink-950 focus:shadow-lift"
      >
        Skip to content
      </a>
      <header className="border-b border-line bg-white">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 text-ink-950" aria-label={`${SITE_NAME} home`}>
            <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true" focusable="false">
              <rect width="32" height="32" rx="8" fill="#0B0E17" />
              <circle cx="16" cy="16" r="8" fill="none" stroke="#2DD4BF" strokeWidth="3" />
              <circle cx="16" cy="16" r="2.5" fill="#7C6CF2" />
            </svg>
            <span className="font-display text-[17px] font-extrabold tracking-[0.08em] text-ink-950">{SITE_NAME}</span>
          </Link>
          <p className="inline-flex items-center gap-2 text-sm font-medium text-ink-500">
            <LockIcon size={16} className="text-aura-600" />
            Secure checkout
          </p>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="min-h-[calc(100vh-8rem)] flex-1 focus:outline-none">
        {children}
      </main>
      <footer className="border-t border-line bg-white">
        <div className="container-page flex flex-col gap-2 py-5 text-sm text-ink-500 sm:flex-row sm:justify-between">
          <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex items-center gap-2 hover:text-ink-950">
            <MailIcon size={16} />
            Need help? {SUPPORT_EMAIL}
          </a>
          <nav aria-label="Policies" className="flex gap-4">
            <Link href="/terms" className="hover:text-ink-950">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-ink-950">
              Privacy
            </Link>
            <Link href="/refund-policy" className="hover:text-ink-950">
              Refunds
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
