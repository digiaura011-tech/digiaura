import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_EMAIL, SUPPORT_RESPONSE_NOTE } from "@/lib/site";
import { FAQ_ITEMS, FaqAccordion } from "@/components/faq";
import { PageHero } from "@/components/page-hero";
import { ArrowRightIcon, BookOpenIcon, MailIcon, ShieldCheckIcon } from "@/components/ui/icons";
import {
  CalendarDaysIcon,
  ClockIcon2,
  LayersIcon,
  MessageSquareTextIcon,
  ReceiptIcon,
  UserRoundIcon,
} from "@/components/ui/template-icons";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact DG AURA support by email for order, payment or download questions. We usually reply within 1 business day (Mon–Fri).",
  alternates: { canonical: "/contact" },
};

/** "We usually reply within 1 business day (Mon–Fri)." → ["We usually reply within 1 business day", "Mon–Fri"]. */
function splitResponseNote(note: string): [string, string | null] {
  const match = /^(.*?)\s*\(([^)]+)\)\.?$/.exec(note);
  return match ? [match[1], match[2]] : [note.replace(/\.$/, ""), null];
}

const QUICK_LINKS = [
  { Icon: UserRoundIcon, title: "My account", text: "Check an order's status and your downloads.", href: "/account" },
  { Icon: ShieldCheckIcon, title: "Refund Policy", text: "When a refund is possible and how to ask.", href: "/refund-policy" },
  { Icon: LayersIcon, title: "Digital Assets", text: "Workflows, courses, templates and design assets.", href: "/digital-assets" },
  { Icon: BookOpenIcon, title: "Ebooks", text: "Practical reads on business, AI and creative work.", href: "/ebooks" },
];

const ORDER_STEPS: [string, string][] = [
  ["Include your order reference", "It's the code shown at checkout and on your account page."],
  ["Use the email you ordered with", "So we can find your order straight away."],
  ["Check My account first", "Your order status and downloads are always there."],
];

export default function ContactPage() {
  const [reply, hours] = splitResponseNote(SUPPORT_RESPONSE_NOTE);

  return (
    <div>
      <PageHero
        eyebrow="Contact"
        title="We're here to help."
        intro="Questions about a product, a payment or a download? Email us and a real person will reply."
      />

      <div className="container-page pt-12 pb-20 sm:pt-16 sm:pb-24">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Email card */}
          <section
            aria-labelledby="email-heading"
            className="relative isolate overflow-hidden rounded-[28px] border border-line bg-white p-7 shadow-lift sm:p-10"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 -z-10 size-72 rounded-full bg-aura-100 blur-3xl"
            />
            <div className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-950 text-aura-400"
              >
                <MailIcon size={24} />
              </span>
              <div>
                <p className="text-sm font-semibold tracking-wide text-aura-600 uppercase">Email support</p>
                <h2 id="email-heading" className="font-display text-2xl font-extrabold text-ink-950">
                  Write to us
                </h2>
              </div>
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-7 block font-display text-2xl font-extrabold break-all text-aura-700 hover:text-ink-950 sm:text-[34px]"
            >
              {SUPPORT_EMAIL}
            </a>
            <ul className="mt-6 flex flex-wrap gap-2.5">
              <li className="inline-flex items-center gap-2 rounded-full bg-paper px-3.5 py-1.5 text-sm font-medium text-ink-700 ring-1 ring-line">
                <ClockIcon2 size={16} className="text-aura-600" /> {reply}
              </li>
              {hours ? (
                <li className="inline-flex items-center gap-2 rounded-full bg-paper px-3.5 py-1.5 text-sm font-medium text-ink-700 ring-1 ring-line">
                  <CalendarDaysIcon size={16} className="text-aura-600" /> {hours}
                </li>
              ) : null}
            </ul>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-aura-600 px-6 font-semibold text-white transition-colors hover:bg-aura-700"
            >
              <MessageSquareTextIcon size={18} /> Open your email app
            </a>
          </section>

          {/* About an order */}
          <section
            aria-labelledby="order-heading"
            className="rounded-[28px] border border-line bg-white p-7 shadow-lift sm:p-9"
          >
            <span
              aria-hidden="true"
              className="grid size-12 place-items-center rounded-xl bg-aura-50 text-aura-600 ring-1 ring-aura-600/10"
            >
              <ReceiptIcon size={22} />
            </span>
            <h2 id="order-heading" className="mt-5 font-display text-xl font-bold text-ink-950">
              Writing about an order?
            </h2>
            <ol className="mt-5 space-y-4">
              {ORDER_STEPS.map(([title, text], index) => (
                <li key={title} className="flex gap-3.5">
                  <span
                    aria-hidden="true"
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-950 text-xs font-bold text-white"
                  >
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-semibold text-ink-950">{title}</span>
                    <span className="block text-[15px] text-ink-500">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <Link
              href="/account"
              className="mt-6 inline-flex items-center gap-1.5 font-semibold text-aura-700 hover:text-ink-950"
            >
              Go to My account <ArrowRightIcon size={16} />
            </Link>
          </section>
        </div>

        {/* Quick links */}
        <nav aria-label="Helpful links" className="mt-6">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {QUICK_LINKS.map(({ Icon, title, text, href }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="group flex h-full gap-4 rounded-[22px] border border-line bg-white p-5 shadow-card transition-shadow hover:shadow-lift"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-paper text-aura-600 ring-1 ring-line"
                  >
                    <Icon size={20} />
                  </span>
                  <span>
                    <span className="flex items-center gap-1 font-semibold text-ink-950">
                      {title}{" "}
                      <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-500">{text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* FAQ */}
        <section
          aria-labelledby="faq-heading"
          className="mt-20 grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16"
        >
          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-sm font-semibold tracking-wide text-aura-600 uppercase">FAQ</p>
            <h2
              id="faq-heading"
              className="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[38px]"
            >
              Common questions
            </h2>
            <p className="mt-3 text-[17px] text-ink-500">
              The quickest answers to what people ask us most. Still stuck? Email us — a real person
              reads every message.
            </p>
          </div>
          <FaqAccordion items={FAQ_ITEMS} />
        </section>
      </div>
    </div>
  );
}
