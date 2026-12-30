import Link from "next/link";
import {
  BRAND_LINE,
  DELIVERY_WORDING,
  LEGAL_LINKS,
  SITE_NAME,
  SUPPORT_EMAIL,
  SUPPORT_RESPONSE_NOTE,
} from "@/lib/site";
import { LogoMark } from "@/components/ui/logo-mark";
import { ClockIcon, MailIcon } from "@/components/ui/icons";

/** Fuller footer labels for the legal links (hrefs still come from LEGAL_LINKS). */
const LEGAL_LABELS: Record<string, string> = {
  "/terms": "Terms & Conditions",
  "/privacy": "Privacy Policy",
  "/refund-policy": "Refund Policy",
};

const GROUPS = [
  {
    title: "Shop",
    links: [
      { href: "/digital-assets", label: "Digital Assets" },
      { href: "/ebooks", label: "Ebooks" },
      { href: "/search", label: "Search" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" },
      { href: "/account", label: "My account" },
      { href: "/login", label: "Login" },
    ],
  },
  {
    title: "Information",
    links: LEGAL_LINKS.map((link) => ({ href: link.href, label: LEGAL_LABELS[link.href] ?? link.label })),
  },
];

/** Footer (specs.md §3): contact email, copyright, Terms / Privacy / Refund Policy, login. */
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="on-dark bg-ink-950 text-white/70">
      <div className="container-page grid gap-12 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5 rounded-lg text-white" aria-label={`${SITE_NAME} home`}>
            <LogoMark dark />
            <span className="font-display text-[17px] font-extrabold tracking-[0.08em]">{SITE_NAME}</span>
          </Link>
          <p className="mt-4 max-w-xs text-[15px]">{BRAND_LINE}</p>
          <div className="mt-6 space-y-2 text-[15px]">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="flex items-center gap-2 break-all text-white hover:text-aura-400"
            >
              <MailIcon size={16} className="shrink-0" />
              {SUPPORT_EMAIL}
            </a>
            <p className="flex items-start gap-2">
              <ClockIcon size={16} className="mt-1 shrink-0" />
              {SUPPORT_RESPONSE_NOTE}
            </p>
          </div>
        </div>
        {GROUPS.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <h2 className="font-sans text-sm font-semibold tracking-wide text-white uppercase">{group.title}</h2>
            <ul className="mt-4 space-y-2.5 text-[15px]">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {SITE_NAME}. All prices in USD. Digital products — delivered as downloadable files.
          </p>
          <p>{DELIVERY_WORDING}</p>
        </div>
      </div>
    </footer>
  );
}
