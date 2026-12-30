import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Refund Policy",
  description:
    "DG AURA Refund Policy (draft) — digital products, manual bank transfer review, rejected orders, and how to request a refund.",
  alternates: { canonical: "/refund-policy" },
};

export default function RefundPolicyPage() {
  return (
    <LegalPage eyebrow="Information" title="Refund Policy" updated="17 December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">1. Digital products</h2>
        <p>
          All products sold by DG AURA are digital downloads delivered by email as a secure link.
          Because files are delivered electronically, purchases are generally final once the
          download link has been used, except where this policy or applicable law says otherwise.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">2. Orders rejected or not approved</h2>
        <p>
          If we reject your payment proof (for example because we cannot match the transfer or the
          amount does not match the order total in USD), we tell you the reason and you are not
          charged by us for that order. If you already transferred money and we cannot approve the
          order, contact us and we will work with you to return the payment or apply it to a
          corrected order.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">3. When we may issue a refund</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>You were charged but the product was never delivered and we cannot resolve it.</li>
          <li>The delivered file is corrupt, incomplete or materially different from its description, and we cannot fix it.</li>
          <li>A duplicate payment was made for the same order.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">4. When refunds do not apply</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Change of mind after you have downloaded or used the file.</li>
          <li>The product does not work with third-party software that is outside the stated requirements.</li>
          <li>Your account was blocked for misuse or abuse.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">5. How to request a refund</h2>
        <p>
          Email support with your order number and the reason for your request. We reply within 1
          business day (Mon–Fri). Approved refunds are returned using the original bank transfer
          details where possible, or as agreed with you. Protection under applicable consumer law
          is not affected by this policy. See our{" "}
          <Link href="/terms" className="underline underline-offset-4">Terms of Service</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
