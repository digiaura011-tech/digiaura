"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SITE_NAME } from "@/lib/site";
import { NavLinks, MOBILE_NAV } from "@/components/nav-links";
import { LogoMark } from "@/components/ui/logo-mark";
import { MenuIcon, SearchIcon, UserIcon, XIcon } from "@/components/ui/icons";

/** Pages whose top band is dark: the header stays dark over them until the visitor scrolls. */
const DARK_TOP_PATHS = new Set([
  "/",
  "/digital-assets",
  "/ebooks",
  "/search",
  "/about",
  "/contact",
  "/terms",
  "/privacy",
  "/refund-policy",
]);

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/**
 * Sticky site header (UI redesign, docs/ui-redesign.md). Dark over the dark
 * hero bands, white on other pages and after scrolling. The primary <nav>
 * holds the four section links (the logo links Home); "My account" and the
 * search box sit outside it. Search is a plain GET form to /search?q=.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const dark = DARK_TOP_PATHS.has(pathname) && !scrolled;

  return (
    <header
      className={cx(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-200",
        dark ? "on-dark border-transparent bg-ink-950 text-white" : "border-line bg-white text-ink-950",
      )}
    >
      <div className="container-page flex h-16 items-center gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg py-1" aria-label={`${SITE_NAME} home`}>
          <LogoMark dark={dark} />
          <span
            className={cx(
              "font-display text-[17px] font-extrabold tracking-[0.08em]",
              dark ? "text-white" : "text-ink-950",
            )}
          >
            {SITE_NAME}
          </span>
        </Link>

        <div className="hidden md:block">
          <NavLinks dark={dark} />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <HeaderSearch dark={dark} className="hidden lg:block" />
          <Link
            href="/account"
            className={cx(
              "hidden h-10 items-center gap-2 rounded-lg px-3 text-[15px] font-medium transition-colors sm:inline-flex",
              dark ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-ink-700 hover:bg-ink-950/5 hover:text-ink-950",
            )}
          >
            <UserIcon size={18} />
            My account
          </Link>
          <MobileMenu dark={dark} pathname={pathname} />
        </div>
      </div>
    </header>
  );
}

/** Search box: a plain GET form, so it works without JavaScript. */
export function HeaderSearch({ dark, className, id = "header-search" }: { dark?: boolean; className?: string; id?: string }) {
  return (
    <form role="search" action="/search" method="get" className={className}>
      <label htmlFor={id} className="sr-only">
        Search products
      </label>
      <div className="relative">
        <SearchIcon
          size={16}
          className={cx("pointer-events-none absolute top-1/2 left-3 -translate-y-1/2", dark ? "text-white/60" : "text-ink-500")}
        />
        <input
          id={id}
          type="search"
          name="q"
          maxLength={100}
          placeholder="Search products"
          className={cx(
            "h-10 w-full rounded-lg border pr-3 pl-9 text-sm focus:ring-3 focus:outline-none lg:w-60",
            dark
              ? "border-white/15 bg-white/5 text-white placeholder:text-white/50 focus:border-aura-400 focus:ring-aura-400/20"
              : "border-line-strong bg-white text-ink-950 placeholder:text-ink-300 focus:border-aura-600 focus:ring-aura-600/15",
          )}
        />
      </div>
    </form>
  );
}

/** Phone/tablet menu: a native modal <dialog> (focus trap + Esc for free). */
function MobileMenu({ dark, pathname }: { dark: boolean; pathname: string }) {
  const ref = useRef<HTMLDialogElement>(null);

  // Close after navigating.
  useEffect(() => {
    ref.current?.close();
  }, [pathname]);

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        aria-label="Open menu"
        className={cx("grid size-11 place-items-center rounded-lg md:hidden", dark ? "hover:bg-white/10" : "hover:bg-ink-950/5")}
      >
        <MenuIcon size={22} />
      </button>
      <dialog
        ref={ref}
        aria-label="Site navigation"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-[86%] max-w-sm bg-white p-5 text-ink-950 shadow-lift backdrop:bg-ink-950/40 backdrop:backdrop-blur-[2px]"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2.5">
            <LogoMark />
            <span className="font-display text-[17px] font-extrabold tracking-[0.08em] text-ink-950">{SITE_NAME}</span>
          </span>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close menu"
            className="grid size-11 place-items-center rounded-lg hover:bg-ink-950/5"
          >
            <XIcon size={22} />
          </button>
        </div>
        <HeaderSearch className="mt-5" id="mobile-search" />
        <nav aria-label="Mobile" className="mt-4">
          <ul className="space-y-1">
            {MOBILE_NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => ref.current?.close()}
                    className={cx(
                      "flex h-12 items-center rounded-lg px-3 text-[17px] font-medium hover:bg-ink-950/5",
                      active ? "bg-aura-50 text-aura-700" : "text-ink-950",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </dialog>
    </>
  );
}
