import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "DG AURA Terms of Service (draft) — orders, pricing in USD, manual bank-transfer payment, delivery and acceptable use.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage eyebrow="Information" title="Terms of Service" updated="17 December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">1. About these terms</h2>
        <p>
          These terms govern your use of DG AURA and any purchase you make from it. By placing an
          order you agree to these terms. If you do not agree, please do not place an order.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">2. Products and licenses</h2>
        <p>
          We sell digital products in two families: Digital Assets (including design resources,
          templates, workflows, tools and courses) and Ebooks. Unless a product description says
          otherwise, your purchase grants you a non-exclusive, non-transferable license to use the
          product for your own personal or business projects. You may not resell, redistribute or
          share the downloadable files as standalone products.
        </p>
        <p>
          Course and workflow products are delivered as downloadable files. They do not include
          live tutoring, hosted video streaming, or a learning-management system.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">3. Prices and payment</h2>
        <p>
          All prices are in United States dollars (USD). We accept payment by manual bank transfer
          only. At checkout you receive an order number and payment instructions; you must transfer
          the exact USD amount using the order number as the bank reference and submit proof of
          payment (a screenshot of the transfer and the transaction ID).
        </p>
        <p>
          Your order stays in <em>awaiting payment</em> until proof is submitted, then{" "}
          <em>pending</em> until an admin reviews it. Orders that remain awaiting payment for 48
          hours may be cancelled automatically.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">4. Review and delivery</h2>
        <p>
          We aim to email your secure download link within 24 hours of order submission during
          review hours. Delivery is a manual team process: a download link is sent only after an
          admin approves your payment proof. If a payment method reference is wrong or the transfer
          cannot be matched, we may reject the order and tell you why.
        </p>
        <p>
          You are responsible for keeping your email address and account credentials secure. Each
          download link is personal and may be limited in time, number of downloads, or revoked if
          abuse is detected.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">5. Accounts and acceptable use</h2>
        <p>
          You must provide accurate contact information and a valid email address. You may not
          attempt to access other customers&apos; orders, bypass payment, probe or interfere with
          the service, or upload unlawful, malicious or infringing files as payment proof.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">6. Intellectual property</h2>
        <p>
          The store, its content and the products remain the intellectual property of DG AURA or
          its licensors. Your purchase gives you the license described above and does not transfer
          ownership of the product files or of the store.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">7. Refunds</h2>
        <p>
          Refunds are handled under our{" "}
          <Link href="/refund-policy" className="underline underline-offset-4">Refund Policy</Link>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">8. Liability</h2>
        <p>
          Products are provided &ldquo;as is&rdquo;. To the extent permitted by law, DG AURA is not
          liable for indirect or consequential losses arising from use of a product. Nothing in
          these terms limits liability that cannot be limited by law.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">9. Changes and contact</h2>
        <p>
          We may update these terms; the &ldquo;last updated&rdquo; date shows the current version.
          Questions can be sent to the support address on our{" "}
          <Link href="/contact" className="underline underline-offset-4">Contact</Link> page.
        </p>
      </section>
    </LegalPage>
  );
}
