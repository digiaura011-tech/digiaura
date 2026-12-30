/**
 * Shared FAQ content + accordion (UI redesign, docs/ui-redesign.md).
 *
 * Answers restate only what the store already does or what the legal pages
 * say: manual bank transfer + proof, 24-hour delivery wording, one product per
 * order, account created at checkout, 48 h purge of unpaid orders
 * (lib/cron/hourly.ts), 90-day / 50-download link limits (lib/download.ts).
 * The owner should review the wording before launch.
 *
 * The accordion uses native <details>/<summary>: keyboard accessible, works
 * without JavaScript, and stays a server component.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDownIcon } from "@/components/ui/icons";
import { SUPPORT_EMAIL } from "@/lib/site";

export interface FaqItem {
  id: string;
  question: string;
  answer: ReactNode;
}

/** Mirrors lib/download.ts (DOWNLOAD_TOKEN_TTL_DAYS / DOWNLOAD_MAX_COUNT); kept as literals so this
 * file never pulls node:crypto into a client bundle. tests/unit/faq.test.ts keeps them in sync. */
export const FAQ_LINK_DAYS = 90;
export const FAQ_LINK_MAX_DOWNLOADS = 50;

const linkClass = "font-medium text-aura-600 underline underline-offset-4";

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "how-pay",
    question: "How do I pay?",
    answer: (
      <p>
        By bank transfer. At checkout you get an order reference and the bank details. Make the transfer, then upload a
        screenshot of the payment together with the transaction ID.
      </p>
    ),
  },
  {
    id: "when-files",
    question: "When will I receive my files?",
    answer: (
      <p>
        After we check your payment, a personal download link is emailed to you — within 24 hours of your order. You can
        also find approved orders under{" "}
        <Link className={linkClass} href="/account">
          My account
        </Link>
        .
      </p>
    ),
  },
  {
    id: "currency",
    question: "Prices are in USD. Can I pay in my local currency?",
    answer: (
      <p>
        Prices are in US dollars. Your bank must credit the full USD amount shown at checkout, and the order reference
        goes in the transfer description.
      </p>
    ),
  },
  {
    id: "account",
    question: "Do I need to create an account?",
    answer: (
      <p>
        No separate sign-up is needed. Your account is created at checkout with your email address and a password, so you
        can sign in later to see your orders and downloads.
      </p>
    ),
  },
  {
    id: "several",
    question: "Can I buy several products in one order?",
    answer: <p>Each order is for one product. Bundles combine several products in one download.</p>,
  },
  {
    id: "rejected",
    question: "What if my payment can't be verified?",
    answer: (
      <p>
        You&apos;ll see the reason on your account page and can contact us at{" "}
        <a className={linkClass} href={`mailto:${SUPPORT_EMAIL}`}>
          {SUPPORT_EMAIL}
        </a>
        . Orders whose payment proof is never submitted are removed after 48 hours.
      </p>
    ),
  },
  {
    id: "refund",
    question: "Can I get a refund?",
    answer: (
      <p>
        Refunds follow our{" "}
        <Link className={linkClass} href="/refund-policy">
          Refund Policy
        </Link>
        . Please read it before you buy — digital downloads are handled differently from physical goods.
      </p>
    ),
  },
  {
    id: "link-expire",
    question: "Does the download link expire?",
    answer: (
      <p>
        Yes. Each download link is personal and works for {FAQ_LINK_DAYS} days and up to {FAQ_LINK_MAX_DOWNLOADS}{" "}
        downloads, so save your files once you have them.
      </p>
    ),
  },
];

/** Pick FAQ items by id, in the given order. */
export function faqItems(ids: string[]): FaqItem[] {
  return ids.map((id) => FAQ_ITEMS.find((f) => f.id === id)).filter((f): f is FaqItem => Boolean(f));
}

export function FaqAccordion({ items, headingLevel = 3 }: { items: FaqItem[]; headingLevel?: 2 | 3 | 4 }) {
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";
  return (
    <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
      {items.map((it) => (
        <details key={it.id} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 px-6 py-5 text-left hover:text-aura-700 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-aura-600 [&::-webkit-details-marker]:hidden">
            <Heading className="font-sans text-[16px] font-semibold text-ink-950 group-hover:text-aura-700">
              {it.question}
            </Heading>
            <ChevronDownIcon className="size-5 shrink-0 text-ink-500 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-6 pb-5 text-ink-700">{it.answer}</div>
        </details>
      ))}
    </div>
  );
}
