import type { ReactNode } from "react";
import { getNewestProducts, type CardProduct } from "@/lib/catalog-data";
import { ProductCover } from "@/components/product-cover";
import { DownloadIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { ClockIcon2, WalletIcon } from "@/components/ui/template-icons";

type AuthShellProps = {
  eyebrow: string;
  title: string;
  intro: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** "plain" drops the divider above the footer line (forgot-password, as in the template). */
  footerVariant?: "divider" | "plain";
};

/** Three real covers for the decorative fan in the brand panel. Never fails the page. */
async function loadFan(): Promise<CardProduct[]> {
  try {
    return await getNewestProducts(3);
  } catch (error) {
    console.error(`[auth-shell] covers failed: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

const FAN_POSITIONS = ["left-0 top-6 -rotate-[8deg]", "right-0 top-0 rotate-[7deg]", "left-[21%] top-10 z-10"];

const POINTS = [
  { Icon: DownloadIcon, text: "See every order and download your approved files any time." },
  { Icon: ShieldCheckIcon, text: "Every payment is checked by a person on our team." },
  { Icon: ClockIcon2, text: "Your download link is emailed within 24 hours of your order." },
  { Icon: WalletIcon, text: "One-time purchases — no subscription." },
];

/**
 * Layout for the account-area pages (sign in, forgot / reset password): the
 * form card next to a dark brand panel, as in the template. The panel repeats
 * facts already stated across the store; it adds no new claims.
 */
export async function AuthShell({ eyebrow, title, intro, children, footer, footerVariant = "divider" }: AuthShellProps) {
  const fan = await loadFan();

  return (
    <div className="relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-[20%] -z-10 size-[520px] rounded-full bg-aura-100 blur-[120px]"
      />
      <div className="container-page py-10 sm:py-16">
        <div className="mx-auto grid max-w-[1040px] overflow-hidden rounded-[28px] border border-line bg-white shadow-lift lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="p-7 sm:p-10 lg:p-12">
            <p className="text-xs font-bold tracking-[0.14em] text-aura-600 uppercase">{eyebrow}</p>
            <h1 className="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[34px]">
              {title}
            </h1>
            <div className="mt-2 text-ink-500">{intro}</div>
            <div className="mt-8">{children}</div>
            {footer ? (
              <div className={footerVariant === "plain" ? "mt-6 text-sm" : "mt-6 border-t border-line pt-6 text-sm text-ink-500"}>
                {footer}
              </div>
            ) : null}
          </div>

          <aside
            aria-label="Why sign in"
            className="on-dark relative isolate overflow-hidden bg-ink-950 p-7 text-white sm:p-10 lg:p-12"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-16 -z-10 size-72 rounded-full bg-aura-400/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -left-10 -z-10 size-72 rounded-full bg-violet-glow/25 blur-3xl"
            />
            <p className="font-display text-2xl leading-tight font-extrabold text-white sm:text-[28px]">
              Your downloads, in one place.
            </p>
            <ul className="mt-6 space-y-4 text-[15px] text-white/80">
              {POINTS.map(({ Icon, text }) => (
                <li key={text} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-aura-400"
                  >
                    <Icon size={16} />
                  </span>
                  <span className="pt-1">{text}</span>
                </li>
              ))}
            </ul>
            {fan.length === 3 ? (
              <div aria-hidden="true" className="relative mt-10 hidden h-[190px] lg:block">
                {fan.map((product, index) => (
                  <div
                    key={product.id}
                    className={`absolute w-[58%] overflow-hidden rounded-2xl border border-white/10 shadow-[0_24px_50px_-20px_rgb(0_0_0/0.7)] ${FAN_POSITIONS[index]}`}
                  >
                    <ProductCover
                      path={product.cover_image_path}
                      title={product.title}
                      subcategorySlug={product.subcategory_slug}
                      subcategoryName={product.subcategory_name}
                      rootSlug={product.root_category_slug}
                      sizes="300px"
                      decorative
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
