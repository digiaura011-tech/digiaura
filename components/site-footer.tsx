import Link from "next/link";
import { LEGAL_LINKS, SITE_NAME, SUPPORT_EMAIL, SUPPORT_RESPONSE_NOTE } from "@/lib/site";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-stone-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div className="space-y-2">
          <p className="text-base font-bold tracking-tight text-stone-900">{SITE_NAME}</p>
          <p className="text-sm leading-relaxed text-stone-600">
            Practical digital assets and ebooks, delivered by email after your bank
            transfer is verified — within 24 hours of order submission.
          </p>
        </div>

        <div className="space-y-2 text-sm">
          <p className="font-semibold text-stone-900">Support</p>
          <p className="text-stone-600">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-900"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p className="text-stone-500">{SUPPORT_RESPONSE_NOTE}</p>
        </div>

        <div className="space-y-2 text-sm">
          <p className="font-semibold text-stone-900">Information</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {LEGAL_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-stone-600 underline-offset-4 hover:text-stone-900 hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/login"
                className="text-stone-600 underline-offset-4 hover:text-stone-900 hover:underline"
              >
                Login
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-stone-100">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-stone-500 sm:px-6">
          © {year} {SITE_NAME}. All prices in USD. Digital products — delivered as
          downloadable files.
        </p>
      </div>
    </footer>
  );
}
