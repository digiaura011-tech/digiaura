import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_EMAIL, SUPPORT_RESPONSE_NOTE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact DG AURA support by email for order, payment or download questions. We usually reply within 1 business day (Mon–Fri).",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <article className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-10">
        <header className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">Contact</p>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
            We are here to help
          </h1>
          <p className="text-base leading-relaxed text-stone-600">
            Support is handled by email — there is no contact form in this version of the store.
            Write to us from the email address you used at checkout so we can find your order
            quickly.
          </p>
        </header>

        <section className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-5">
          <h2 className="text-lg font-semibold text-stone-900">Email support</h2>
          <p className="text-base">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-semibold text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p className="text-sm leading-relaxed text-stone-600">{SUPPORT_RESPONSE_NOTE}</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-stone-900">What to include</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
            <li>Your order number (<code className="rounded bg-stone-100 px-1">DGA-…</code>) if you have one.</li>
            <li>The product name and the email address used at checkout.</li>
            <li>A short description of the issue (for example, a payment not yet approved or a download link that does not open).</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-stone-900">Common requests</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
            <li>
              <strong>Payment approval or delivery:</strong> include your order number and your
              transfer transaction ID.
            </li>
            <li>
              <strong>Rejected payment:</strong> check the reason shown on your{" "}
              <Link href="/account" className="underline underline-offset-4">account</Link> page,
              then reply to us if you need help resolving it.
            </li>
            <li>
              <strong>Refunds or returns:</strong> see our{" "}
              <Link href="/refund-policy" className="underline underline-offset-4">Refund Policy</Link>.
            </li>
            <li>
              <strong>Privacy or deletion requests:</strong> see our{" "}
              <Link href="/privacy" className="underline underline-offset-4">Privacy Policy</Link>.
            </li>
          </ul>
        </section>
      </article>
    </div>
  );
}
