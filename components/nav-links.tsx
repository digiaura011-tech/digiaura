"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PRIMARY_NAV } from "@/lib/site";

/**
 * Header section links (UI redesign): the four PRIMARY_NAV sections after
 * Home — the logo is the Home link, as in the design template. Labels come
 * from PRIMARY_NAV, never from the database. PRIMARY_NAV itself is unchanged
 * (the sitemap still uses all five entries).
 */
export const HEADER_NAV = PRIMARY_NAV.filter((item) => item.href !== "/");

/** Phone menu: Home, the four sections, then My account. */
export const MOBILE_NAV = [...PRIMARY_NAV, { label: "My account", href: "/account" }] as const;

export function NavLinks({ dark = true }: { dark?: boolean }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary">
      <ul className="flex items-center gap-1 whitespace-nowrap">
        {HEADER_NAV.map((item) => {
          const isActive = pathname === item.href;
          const tone = dark
            ? isActive
              ? "text-white"
              : "text-white/80 hover:text-white"
            : isActive
              ? "bg-ink-950/5 text-ink-950"
              : "text-ink-700 hover:bg-ink-950/5 hover:text-ink-950";
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-[15px] font-medium transition-colors ${tone}`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
