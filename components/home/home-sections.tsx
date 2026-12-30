import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND_LINE, SUPPORT_EMAIL } from "@/lib/site";
import type { CardProduct } from "@/lib/catalog-data";
import type { HomeCollection, HomeProduct } from "@/lib/home-data";
import { ProductCard } from "@/components/product-card";
import { ProductCover } from "@/components/product-cover";
import { FaqAccordion, faqItems } from "@/components/faq";
import { PriceTag } from "@/components/home/price-tag";
import { KIND_STYLE, kindOf } from "@/components/home/kind";
import {
  ArrowRightIcon,
  BankIcon,
  BookOpenIcon,
  DownloadIcon,
  FileTextIcon,
  LayersIcon,
  MailIcon,
  MessageIcon,
  PointerIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WalletIcon,
} from "@/components/ui/icons";

/*
 * Home sections below the hero — a copy of the design template
 * (website templat/src/components/home/HomeSections.tsx). Every product,
 * price and count comes from the published catalog.
 */

const SUPPORT_REPLY = "We usually reply within 1 business day";
const SUPPORT_HOURS = "Mon–Fri";

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

// ---------- shared bits ----------

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return (
    <p className={cx("text-xs font-bold tracking-[0.16em] uppercase", dark ? "text-aura-400" : "text-aura-600")}>
      {children}
    </p>
  );
}

const secondaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line-strong bg-white px-5 text-[15px] font-semibold whitespace-nowrap text-ink-950 transition-[background-color,border-color,color,box-shadow,transform] duration-150 hover:border-ink-300 hover:bg-paper active:translate-y-px";

function Heading({
  id,
  eyebrow,
  title,
  intro,
  href,
  linkLabel = "View all",
  dark,
  center,
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  href?: string;
  linkLabel?: string;
  dark?: boolean;
  center?: boolean;
}) {
  return (
    <div
      className={cx(
        "mb-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between",
        center && "items-center text-center sm:flex-col sm:items-center",
      )}
    >
      <div className={cx("max-w-2xl", center && "mx-auto")}>
        <Eyebrow dark={dark}>{eyebrow}</Eyebrow>
        <h2
          id={id}
          className={cx(
            "mt-2 font-display text-[30px] leading-[1.1] font-extrabold tracking-tight sm:text-[40px]",
            dark ? "text-white" : "text-ink-950",
          )}
        >
          {title}
        </h2>
        {intro ? (
          <p className={cx("mt-3 text-[17px] leading-relaxed", dark ? "text-white/70" : "text-ink-500")}>{intro}</p>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className={cx(
            "group inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-full border px-5 text-sm font-semibold transition-colors sm:self-auto",
            dark
              ? "border-white/20 text-white hover:border-white/50 hover:bg-white/5"
              : "border-line-strong bg-white text-ink-950 hover:border-ink-300",
          )}
        >
          {linkLabel} <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      ) : null}
    </div>
  );
}

function Band({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={cx("py-16 sm:py-24", className)}>
      <div className="container-page">{children}</div>
    </section>
  );
}

function CardGrid({ products, cols = 3 }: { products: CardProduct[]; cols?: 2 | 3 | 4 }) {
  return (
    <ul className={cx("grid gap-6 sm:grid-cols-2", cols === 3 && "md:grid-cols-3", cols === 4 && "lg:grid-cols-4")}>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  );
}

function Cover({ product, className, sizes, priority }: { product: CardProduct; className: string; sizes?: string; priority?: boolean }) {
  return (
    <ProductCover
      path={product.cover_image_path}
      title={product.title}
      subcategorySlug={product.subcategory_slug}
      subcategoryName={product.subcategory_name}
      rootSlug={product.root_category_slug}
      sizes={sizes}
      priority={priority}
      decorative
      className={className}
    />
  );
}

// ---------- trust strip ----------

export function TrustStrip() {
  const items = [
    { Icon: WalletIcon, text: "One-time purchase", tint: "bg-[#FDF0CF] text-[#5C4200]" },
    { Icon: MailIcon, text: "Personal download link by email", tint: "bg-[#DDF3EF] text-[#0B4F49]" },
    { Icon: ShieldCheckIcon, text: "Payment checked by a person", tint: "bg-[#E6E4FB] text-[#352C8A]" },
    { Icon: DownloadIcon, text: "Downloadable files you keep", tint: "bg-[#E2E9F5] text-[#1B357D]" },
  ];
  return (
    <div className="border-b border-line bg-white">
      <ul className="container-page grid grid-cols-1 gap-x-6 gap-y-3 py-5 min-[420px]:grid-cols-2 md:grid-cols-4">
        {items.map(({ Icon, text, tint }) => (
          <li key={text} className="flex items-center gap-3 text-sm font-semibold text-ink-950">
            <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl", tint)}>
              <Icon size={18} />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- categories ----------

/** Template wording, used when the category has no description in the database. */
const COLLECTION_FALLBACK: Record<string, string> = {
  "digital-assets": "AI workflows, courses, templates and design resources.",
  ebooks: "Practical, focused reads on business, AI and creative work.",
};

export function Categories({ collections, products }: { collections: HomeCollection[]; products: HomeProduct[] }) {
  return (
    <Band id="cat-title">
      <Heading
        id="cat-title"
        eyebrow="Browse"
        title="Find what you need"
        intro="Two collections, organised by what you want to get done."
      />
      <div className="grid gap-6 md:grid-cols-2">
        {collections.map((c) => (
          <CollectionCard key={c.slug} collection={c} products={products} />
        ))}
      </div>
    </Band>
  );
}

function CollectionCard({ collection, products }: { collection: HomeCollection; products: HomeProduct[] }) {
  const isEbooks = collection.slug === "ebooks";
  const Icon = isEbooks ? BookOpenIcon : LayersIcon;
  const total = collection.productCount;
  const thumbs = products.filter((p) => p.root_category_slug === collection.slug).slice(0, 3);
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[28px] border border-line bg-white shadow-card transition-shadow hover:shadow-lift">
      {thumbs.length > 0 ? (
        <div className={cx("grid grid-cols-3 gap-2 p-3", isEbooks ? "bg-[#F3EBDD]" : "bg-[#DDF3EF]")} aria-hidden="true">
          {thumbs.map((p) => (
            <div
              key={p.id}
              className="overflow-hidden rounded-xl ring-1 ring-ink-950/5 transition-transform duration-300 group-hover:-translate-y-0.5"
            >
              <Cover product={p} className="aspect-[4/3] w-full" sizes="(min-width: 768px) 180px, 30vw" />
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex flex-1 flex-col p-7">
        <div className="flex items-center justify-between gap-4">
          <h3 className="flex items-center gap-2.5 font-display text-2xl font-bold text-ink-950">
            <Icon size={24} className="text-aura-600" />
            <Link href={`/${collection.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {collection.name}
            </Link>
          </h3>
          <span className="tabular shrink-0 rounded-full bg-paper px-3 py-1 text-sm font-semibold text-ink-700 ring-1 ring-line">
            {total} {total === 1 ? "product" : "products"}
          </span>
        </div>
        <p className="mt-2 text-ink-500">{collection.description ?? COLLECTION_FALLBACK[collection.slug]}</p>
        <ul className="relative z-10 mt-5 flex flex-wrap gap-2">
          {collection.subcategories.slice(0, 8).map((s) => (
            <li key={s.slug}>
              <Link
                href={`/${collection.slug}?subcategory=${s.slug}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-white px-3 text-sm text-ink-700 hover:border-aura-600 hover:text-aura-700"
              >
                {s.name} <span className="tabular text-ink-500">{s.productCount}</span>
              </Link>
            </li>
          ))}
        </ul>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-6 font-semibold text-aura-700 group-has-[h3_a:focus-visible]:underline">
          Explore {collection.name} <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </article>
  );
}

// ---------- newest: bento (template "Featured products" layout) ----------

/**
 * Newest products (FR-2.6: never includes the featured Offer). Keeps
 * id="newest-heading" — the storefront smoke test reads this section.
 */
export function Newest({ products }: { products: CardProduct[] }) {
  const [lead, ...rest] = products;
  return (
    <Band id="newest-heading">
      <Heading id="newest-heading" eyebrow="Just added" title="Newest products" href="/digital-assets" />
      {lead ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
          <li className="col-span-2 lg:row-span-2">
            <LeadCard product={lead} />
          </li>
          {rest.map((p) => (
            <li key={p.id}>
              <CompactCard product={p} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-[22px] border border-dashed border-line-strong bg-white p-10 text-center">
          <p className="text-base font-semibold text-ink-950">Products coming soon</p>
          <p className="mt-1 text-sm text-ink-500">
            New products are on the way — contact us at{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="link">
              {SUPPORT_EMAIL}
            </a>{" "}
            if you are looking for something specific.
          </p>
        </div>
      )}
    </Band>
  );
}

/** Large card: big image, type badge, summary and price. */
function LeadCard({ product }: { product: CardProduct }) {
  const s = KIND_STYLE[kindOf(product)];
  const Icon = s.Icon;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[28px] border border-line bg-white shadow-card transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative aspect-[4/3] lg:aspect-auto lg:min-h-[300px] lg:flex-1">
        <div className="absolute inset-0 overflow-hidden">
          <Cover
            product={product}
            sizes="(min-width: 1280px) 700px, (min-width: 1024px) 55vw, 100vw"
            className="h-full w-full transition-transform duration-300 group-hover:scale-[1.01]"
          />
        </div>
        <span
          className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold shadow-card"
          style={{ color: s.ink }}
        >
          <Icon size={14} /> {s.label}
        </span>
      </div>
      <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-7">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{product.subcategory_name}</p>
          <h3 className="mt-1.5 font-display text-2xl leading-tight font-bold text-ink-950">
            <Link
              href={`/product/${product.slug}`}
              className="after:absolute after:inset-0 focus-visible:outline-none group-has-[:focus-visible]:underline"
            >
              {product.title}
            </Link>
          </h3>
          {product.tagline ? <p className="mt-2 text-[15px] text-ink-500">{product.tagline}</p> : null}
        </div>
        <div className="shrink-0">
          <PriceTag price={product.price_usd} compareAt={product.compare_at_price_usd} size="lg" />
        </div>
      </div>
    </article>
  );
}

/** Smaller card for the bento grid. */
function CompactCard({ product }: { product: CardProduct }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[22px] border border-line bg-white shadow-card transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative">
        <Cover
          product={product}
          sizes="(min-width: 1024px) 260px, 46vw"
          className="aspect-[4/3] w-full transition-transform duration-300 group-hover:scale-[1.015]"
        />
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">{KIND_STYLE[kindOf(product)].label}</p>
        <h3 className="mt-1 text-sm leading-snug font-semibold text-ink-950 sm:text-[15px]">
          <Link
            href={`/product/${product.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none group-has-[:focus-visible]:underline"
          >
            {product.title}
          </Link>
        </h3>
        <div className="mt-auto pt-3">
          <PriceTag price={product.price_usd} compareAt={product.compare_at_price_usd} />
        </div>
      </div>
    </article>
  );
}

// ---------- product rows ----------

/** Product row on a dark band (AI workflows). */
export function DarkRow({ id, eyebrow, title, intro, href, products }: { id: string; eyebrow: string; title: string; intro: string; href: string; products: CardProduct[] }) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={id} className="on-dark relative isolate overflow-hidden bg-ink-950 py-16 text-white sm:py-24">
      <div aria-hidden="true" className="absolute -top-40 -left-32 -z-10 size-[520px] rounded-full bg-aura-400/15 blur-[120px]" />
      <div aria-hidden="true" className="absolute -right-24 -bottom-40 -z-10 size-[480px] rounded-full bg-violet-glow/20 blur-[130px]" />
      <div className="container-page">
        <Heading id={id} eyebrow={eyebrow} title={title} intro={intro} href={href} dark />
        <CardGrid products={products.slice(0, 3)} />
      </div>
    </section>
  );
}

/** Heading on the left, cards on the right (desktop). */
export function SplitRow({ id, eyebrow, title, intro, href, products, className }: { id: string; eyebrow: string; title: string; intro: string; href: string; products: CardProduct[]; className?: string }) {
  if (products.length === 0) return null;
  return (
    <Band id={id} className={className}>
      <div className="grid gap-10 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-14">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 id={id} className="mt-2 font-display text-[30px] leading-[1.1] font-extrabold tracking-tight text-ink-950 sm:text-[40px]">
            {title}
          </h2>
          <p className="mt-3 text-[17px] leading-relaxed text-ink-500">{intro}</p>
          <Link href={href} className={`${secondaryButton} mt-7`}>
            View all <ArrowRightIcon size={16} />
          </Link>
        </div>
        <CardGrid products={products.slice(0, 4)} cols={2} />
      </div>
    </Band>
  );
}

/** Standard row with a heading and a 3- or 4-column grid. */
export function Row({ id, eyebrow, title, intro, href, products, cols = 3, className }: { id: string; eyebrow: string; title: string; intro: string; href: string; products: CardProduct[]; cols?: 3 | 4; className?: string }) {
  if (products.length === 0) return null;
  return (
    <Band id={id} className={className}>
      <Heading id={id} eyebrow={eyebrow} title={title} intro={intro} href={href} />
      <CardGrid products={products.slice(0, cols)} cols={cols} />
    </Band>
  );
}

// ---------- how it works ----------

export function HowItWorks() {
  const steps = [
    { Icon: PointerIcon, title: "Choose a product", text: "Open the product page and press Buy Now. One product per order." },
    { Icon: BankIcon, title: "Pay by bank transfer", text: "Checkout shows your order reference and the bank details to copy." },
    { Icon: FileTextIcon, title: "Upload your payment proof", text: "Add the transaction ID and a screenshot. Your account is created here." },
    { Icon: DownloadIcon, title: "Get your download link", text: "We check the payment and email your personal link within 24 hours." },
  ];
  return (
    <Band id="how-title" className="border-y border-line bg-white">
      <Heading
        id="how-title"
        eyebrow="How it works"
        title="From checkout to download in four steps"
        intro="No subscriptions and no card details — just a bank transfer checked by a real person."
        center
      />
      <ol className="relative grid gap-10 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        <span
          aria-hidden="true"
          className="absolute top-8 right-[12%] left-[12%] hidden h-px bg-[linear-gradient(to_right,transparent,var(--color-line-strong)_15%,var(--color-line-strong)_85%,transparent)] lg:block"
        />
        {steps.map(({ Icon, title, text }, i) => (
          <li key={title} className="relative flex h-full flex-col items-center text-center">
            <span className="relative grid size-16 place-items-center rounded-2xl bg-ink-950 text-aura-400 shadow-lift">
              <Icon size={24} />
              <span
                className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-aura-400 text-xs font-extrabold text-ink-950 ring-4 ring-white"
                aria-hidden="true"
              >
                {i + 1}
              </span>
            </span>
            <h3 className="mt-5 font-display text-lg font-bold text-ink-950">
              <span className="sr-only">Step {i + 1}: </span>
              {title}
            </h3>
            <p className="mt-2 max-w-[260px] text-[15px] text-ink-500">{text}</p>
          </li>
        ))}
      </ol>
    </Band>
  );
}

// ---------- why us ----------

export function WhyUs() {
  const points = [
    { Icon: SparklesIcon, title: "Practical, not padded", text: "Focused products with clear steps — made to get a specific job done, without filler." },
    { Icon: WalletIcon, title: "One-time purchase", text: "No subscriptions and no platform to log into — you get the files as a download." },
    { Icon: ShieldCheckIcon, title: "A person checks every order", text: "Payments are verified by our team, and your download link is personal to you." },
    { Icon: MailIcon, title: "Real support", text: `${SUPPORT_REPLY} (${SUPPORT_HOURS}) at ${SUPPORT_EMAIL}.` },
  ];
  return (
    <Band id="why-title">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Why DG AURA</Eyebrow>
          <h2 id="why-title" className="mt-2 font-display text-[30px] leading-[1.1] font-extrabold tracking-tight text-ink-950 sm:text-[40px]">
            Digital products made for people who&apos;d rather be doing the work.
          </h2>
          <p className="mt-4 text-[17px] text-ink-500">{BRAND_LINE}</p>
          <Link href="/about" className={`${secondaryButton} mt-8`}>
            About DG AURA <ArrowRightIcon size={16} />
          </Link>
        </div>
        <ul className="grid gap-5 sm:grid-cols-2">
          {points.map(({ Icon, title, text }) => (
            <li
              key={title}
              className="group relative h-full overflow-hidden rounded-[22px] border border-line bg-white p-6 shadow-card transition-shadow hover:shadow-lift"
            >
              <span aria-hidden="true" className="absolute -top-12 -right-12 size-36 rounded-full bg-aura-400/10 blur-2xl" />
              <span className="relative grid size-12 place-items-center rounded-xl bg-aura-50 text-aura-700 ring-1 ring-aura-600/10">
                <Icon size={22} />
              </span>
              <h3 className="relative mt-5 font-display text-lg font-bold text-ink-950">{title}</h3>
              <p className="relative mt-2 text-[15px] leading-relaxed [overflow-wrap:anywhere] text-ink-500">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </Band>
  );
}

// ---------- FAQ ----------

export function Faq() {
  return (
    <Band id="faq-title" className="border-t border-line bg-white">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>FAQ</Eyebrow>
          <h2 id="faq-title" className="mt-2 font-display text-[30px] leading-[1.1] font-extrabold tracking-tight text-ink-950 sm:text-[40px]">
            Questions before you buy
          </h2>
          <div className="mt-7 rounded-[22px] bg-paper p-5 ring-1 ring-line">
            <p className="flex items-center gap-2 font-semibold text-ink-950">
              <MessageIcon size={18} className="text-aura-600" /> Can&apos;t find your answer?
            </p>
            <p className="mt-1 text-[15px] text-ink-500">
              <Link href="/contact" className="font-semibold text-aura-700 underline underline-offset-4">
                Contact us
              </Link>{" "}
              — {SUPPORT_REPLY.toLowerCase()}.
            </p>
          </div>
        </div>
        <FaqAccordion items={faqItems(["how-pay", "when-files", "currency", "account", "several", "rejected"])} />
      </div>
    </Band>
  );
}

// ---------- help band ----------

export function HelpBand() {
  return (
    <section aria-labelledby="help-title" className="bg-white pb-16 sm:pb-24">
      <div className="container-page">
        <div className="on-dark relative isolate overflow-hidden rounded-[32px] bg-ink-950 px-7 py-12 text-white sm:px-12 sm:py-14">
          <div aria-hidden="true" className="absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-aura-400/25 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-28 left-10 -z-10 size-72 rounded-full bg-violet-glow/25 blur-3xl" />
          <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
            <div>
              <h2 id="help-title" className="font-display text-[28px] leading-tight font-extrabold text-white sm:text-[36px]">
                Not sure which product fits?
              </h2>
              <p className="mt-2 max-w-lg text-[17px] text-white/70">
                Email us what you&apos;re working on — we&apos;ll point you to the right one.
              </p>
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex min-h-12 max-w-full shrink-0 items-center gap-2 rounded-lg bg-white px-6 py-2 font-semibold [overflow-wrap:anywhere] text-ink-950 hover:bg-aura-50"
            >
              <MailIcon size={18} className="shrink-0" /> {SUPPORT_EMAIL}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
