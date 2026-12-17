import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description:
    "About DG AURA — practical digital assets and ebooks for creators, freelancers and small teams, delivered by email after payment verification.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <article className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-10">
        <header className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">About</p>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
            Practical digital products, without the fluff
          </h1>
          <p className="text-base leading-relaxed text-stone-600">
            DG AURA is a small digital store for creators, freelancers and small teams. We sell
            two families of products: <strong>Digital Assets</strong> (templates, design
            resources, workflows, courses and tools) and <strong>Ebooks</strong> (focused
            practical guides).
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-stone-900">How it works</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
            <li>Browse the catalog, open a product and select <strong>Buy Now</strong>.</li>
            <li>
              Your order number is created on the checkout page and used as the bank-transfer
              reference. You submit proof of payment (screenshot + transaction ID).
            </li>
            <li>
              An admin reviews your payment. Once approved, we email your secure download link.
              Our process commitment is delivery within 24 hours of order submission during
              review hours.
            </li>
          </ol>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-stone-900">What we value</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
            <li>Clear, honest product descriptions — you know exactly what you get.</li>
            <li>Simple manual bank transfer with USD prices and a fixed order reference.</li>
            <li>Human support by email for payment questions, downloads and refunds.</li>
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl bg-stone-50 p-5">
          <h2 className="text-lg font-semibold text-stone-900">Questions?</h2>
          <p className="text-sm leading-relaxed text-stone-600">
            Visit the <Link href="/contact" className="underline underline-offset-4">Contact</Link>{" "}
            page or email us at{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-stone-900 underline underline-offset-4">
              {SUPPORT_EMAIL}
            </a>
            . You can also read our{" "}
            <Link href="/terms" className="underline underline-offset-4">Terms</Link>,{" "}
            <Link href="/privacy" className="underline underline-offset-4">Privacy Policy</Link>{" "}
            and{" "}
            <Link href="/refund-policy" className="underline underline-offset-4">Refund Policy</Link>.
          </p>
        </section>
      </article>
    </div>
  );
}
