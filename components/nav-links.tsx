"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PRIMARY_NAV } from "@/lib/site";

/**
 * Primary navigation — exactly five items in fixed order (specs.md §3, AC-1).
 * Labels come from PRIMARY_NAV, never from the database.
 */
export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {PRIMARY_NAV.map((item) => {
        const isActive =
          item.href === "/" ? pathname === "/" : pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={
              isActive
                ? "font-semibold text-stone-900 underline decoration-amber-600 decoration-2 underline-offset-4"
                : "font-medium text-stone-600 transition-colors hover:text-stone-900"
            }
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
