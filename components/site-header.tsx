import Link from "next/link";
import { SITE_NAME } from "@/lib/site";
import { NavLinks } from "@/components/nav-links";

export function SiteHeader() {
  return (
    <header className="border-b border-stone-200 bg-white/90">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
        <Link
          href="/"
          className="text-lg font-bold tracking-tight text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
        >
          {SITE_NAME}
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
