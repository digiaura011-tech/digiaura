import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "DG AURA Privacy Policy (draft) — what data we collect, the processors we use (Supabase, Resend, Cloudflare, Hostinger), and retention including 12-month payment screenshot retention.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Information" title="Privacy Policy" updated="17 December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">1. What we collect</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Account details: your email address, display name, phone number and password (stored hashed by our authentication provider).</li>
          <li>Order details: product purchased, order number, contact details, payment method, transaction ID, payment status and admin notes.</li>
          <li>Payment proof: the screenshot you upload and the transfer details you enter.</li>
          <li>Technical data: IP address and basic request logs used for security, rate limiting and bot protection.</li>
          <li>Download records: download timestamps and counts for the files you purchased.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">2. Why we use it</h2>
        <p>
          We use your data to process orders, verify payments, deliver downloads, provide customer
          support, prevent fraud and abuse, and meet our legal obligations. We do not sell your
          personal data.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">3. Service providers</h2>
        <p>We rely on the following processors to run the store:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Supabase</strong> — database, authentication, file storage and signed URLs.
          </li>
          <li>
            <strong>Resend</strong> — transactional email (email verification codes, order
            confirmations, review decisions and download links, password resets).
          </li>
          <li>
            <strong>Cloudflare</strong> — Turnstile bot protection on checkout and login forms.
          </li>
          <li>
            <strong>Hostinger</strong> — application hosting for the store.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">4. Cookies and local storage</h2>
        <p>
          We use strictly necessary cookies for sign-in sessions, the checkout session, and bot
          protection. We do not use advertising or analytics tracking cookies in this version.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">5. Retention</h2>
        <p>
          Payment screenshots are kept for up to 12 months after your order so we can handle
          payment disputes, chargeback requests and refund questions; they are then deleted on a
          scheduled purge. Abandoned orders that are never submitted for payment are deleted after
          48 hours. Account and order records are kept while your account is active and as needed
          to meet legal obligations.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">6. Your choices and rights</h2>
        <p>
          Depending on where you live, you may have rights to access, correct, export or delete
          your personal data. You can request deletion of your account and data by emailing
          support; verified requests are fulfilled within 30 days. Deletion removes your profile,
          orders and stored payment screenshots, except records we must keep by law.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">7. Security and other policies</h2>
        <p>
          Data is transmitted over HTTPS and access to payment screenshots and product files is
          restricted to short-lived signed links. See our{" "}
          <Link href="/terms" className="underline underline-offset-4">Terms of Service</Link> and{" "}
          <Link href="/refund-policy" className="underline underline-offset-4">Refund Policy</Link>{" "}
          for related terms.
        </p>
      </section>
    </LegalPage>
  );
}
