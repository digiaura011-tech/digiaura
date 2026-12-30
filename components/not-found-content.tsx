import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon, MailIcon, SearchIcon } from "@/components/ui/icons";
import { HomeIcon, LayersIcon } from "@/components/ui/template-icons";

const HELP_LINKS = [
  { href: "/", label: "Homepage", text: "Start from the top", Icon: HomeIcon },
  { href: "/digital-assets", label: "Digital Assets", text: "Workflows, courses, templates", Icon: LayersIcon },
  { href: "/ebooks", label: "Ebooks", text: "Practical reads", Icon: BookOpenIcon },
  { href: "/contact", label: "Contact", text: "Ask a real person", Icon: MailIcon },
];

/**
 * Shared body of the 404 page (store-group, checkout-group and root
 * not-found files), as in the template. `what="product"` words it for a
 * missing product. The search box is a plain GET form to /search?q=.
 *
 * No data fetching here: Next embeds not-found boundaries in every page's RSC
 * payload, so a product strip would leak product titles into other pages
 * (smoke-storefront "must not contain" checks). The template's "Featured
 * products" strip is therefore left out.
 */
export function NotFoundContent({ what = "page" }: { what?: "page" | "product" }) {
  const isProduct = what === "product";

  return (
    <>
      <div className="relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 -z-10 size-[520px] -translate-x-1/2 rounded-full bg-aura-400/15 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-20 right-[-10%] -z-10 size-[380px] rounded-full bg-violet-glow/10 blur-[110px]"
        />

        <div className="container-page flex flex-col items-center py-14 text-center sm:py-20">
          {/* Big faded code: decoration only, drawn through CSS content so screen readers skip it. */}
          <p
            aria-hidden="true"
            data-code="404"
            className="font-display text-[120px] leading-none font-extrabold tracking-tighter text-ink-950/[0.07] before:content-[attr(data-code)] sm:text-[180px]"
          />
          <p className="-mt-3 text-sm font-semibold tracking-wide text-aura-700 uppercase sm:-mt-6">
            {isProduct ? "Product not found" : "Page not found"}
          </p>
          <h1 className="mt-2 text-[32px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[42px]">
            {isProduct ? "This product isn't available" : "We can't find that page"}
          </h1>
          <p className="mt-3 max-w-md text-[17px] text-ink-500">
            {isProduct
              ? "It may have been removed or renamed. Have a look at what's in the store now."
              : "The link may be broken or the page may have moved."}
          </p>

          <form
            role="search"
            action="/search"
            method="get"
            className="mt-8 flex w-full max-w-lg gap-2 rounded-2xl border border-line bg-white p-1.5 shadow-lift focus-within:border-aura-600/50"
          >
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search products</span>
              <SearchIcon
                size={20}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-500"
              />
              <input
                type="search"
                name="q"
                placeholder="Search workflows, ebooks, templates…"
                className="h-12 w-full rounded-xl bg-transparent pr-3 pl-11 text-ink-950 placeholder:text-ink-500 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="h-12 shrink-0 rounded-xl bg-aura-600 px-5 font-semibold text-white transition-colors hover:bg-aura-700"
            >
              Search
            </button>
          </form>

          <nav aria-label="Helpful links" className="mt-10 w-full max-w-4xl">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {HELP_LINKS.map(({ href, label, text, Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group flex h-full items-center gap-3 rounded-[22px] border border-line bg-white p-4 text-left shadow-card transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink-950 text-aura-400"
                    >
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 font-semibold text-ink-950">
                        {label}{" "}
                        <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-0.5" />
                      </span>
                      <span className="block text-sm text-ink-500">{text}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

    </>
  );
}
