import type { Metadata } from "next";
import Link from "next/link";
import { parseCatalogParams } from "@/lib/catalog";
import { getListingData, type CardProduct, type SubcategoryOption } from "@/lib/catalog-data";
import { ROOTS, SUPPORT_EMAIL, SUPPORT_RESPONSE_NOTE, type RootSlug } from "@/lib/site";
import { ProductCover } from "@/components/product-cover";
import { HeroBackdrop, HeroPill } from "@/components/page-hero";
import { ArrowRightIcon, BookOpenIcon, DownloadIcon, MailIcon, ShieldCheckIcon } from "@/components/ui/icons";
import {
  BanknoteIcon,
  FileCheckIcon,
  LayersIcon,
  MousePointerClickIcon,
  SparklesIcon2 as SparklesIcon,
  WalletIcon,
} from "@/components/ui/template-icons";

export const metadata: Metadata = {
  title: "About",
  description:
    "About DG AURA — practical digital assets and ebooks for creators, freelancers and small teams, delivered by email after payment verification.",
  alternates: { canonical: "/about" },
};

/** The collection cards show live catalog counts, so the page renders per request. */
export const dynamic = "force-dynamic";

type Collection = {
  slug: RootSlug;
  products: CardProduct[];
  subcategories: (SubcategoryOption & { count: number })[];
};

/** Read-only catalog snapshot for the decorative mosaic and the collection cards. Never fails the page. */
async function loadCollections(): Promise<Collection[]> {
  const filters = parseCatalogParams({});
  const roots: RootSlug[] = ["digital-assets", "ebooks"];
  return Promise.all(
    roots.map(async (slug) => {
      try {
        const data = await getListingData(slug, filters);
        const counts = new Map<string, number>();
        for (const product of data.products) {
          counts.set(product.subcategory_slug, (counts.get(product.subcategory_slug) ?? 0) + 1);
        }
        return {
          slug,
          products: data.products,
          subcategories: data.subcategories
            .map((sub) => ({ ...sub, count: counts.get(sub.slug) ?? 0 }))
            .filter((sub) => sub.count > 0),
        };
      } catch (error) {
        console.error(`[about] catalog snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
        return { slug, products: [], subcategories: [] };
      }
    }),
  );
}

const VALUES = [
  { Icon: SparklesIcon, title: "Practical, not padded", text: "Focused products with clear steps — made to get a specific job done, without filler." },
  { Icon: WalletIcon, title: "One-time purchase", text: "No subscriptions and no platform to log into — you get the files as a download you keep." },
  { Icon: ShieldCheckIcon, title: "A person checks every order", text: "Payments are verified by our team, and your download link is personal to you." },
  { Icon: MailIcon, title: "Real support", text: `${SUPPORT_RESPONSE_NOTE.replace(/\.$/, "")} at ${SUPPORT_EMAIL}.` },
];

const STEPS = [
  { Icon: MousePointerClickIcon, title: "Choose a product", text: "Open the product page and press Buy Now. One product per order." },
  { Icon: BanknoteIcon, title: "Pay by bank transfer", text: "Checkout shows your order reference and the bank details to copy." },
  { Icon: FileCheckIcon, title: "Upload your proof", text: "Add the transaction ID and a screenshot of the payment." },
  { Icon: DownloadIcon, title: "Get your download link", text: "We check the payment and email your personal link within 24 hours." },
];

export default async function AboutPage() {
  const collections = await loadCollections();
  const all = collections.flatMap((c) => c.products);

  return (
    <div>
      {/* Hero */}
      <section
        aria-labelledby="about-title"
        className="on-dark relative isolate -mt-16 overflow-hidden bg-ink-950 pt-16 text-white"
      >
        <HeroBackdrop variant="about" />
        <div className="container-page grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:py-24">
          <div>
            <HeroPill>
              <SparklesIcon size={16} className="text-aura-400" /> About DG AURA
            </HeroPill>
            <h1
              id="about-title"
              className="mt-6 text-[40px] leading-[1.06] font-extrabold tracking-tight text-white sm:text-[56px]"
            >
              Practical digital products,{" "}
              <span className="bg-gradient-to-r from-aura-400 to-[#A99FF7] bg-clip-text text-transparent">
                without the fluff.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70">
              We make and curate workflows, ebooks, courses and templates for small teams and solo founders who want to get things done.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/digital-assets"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-lg bg-white px-7 text-base font-semibold whitespace-nowrap text-ink-950 transition-colors hover:bg-aura-50"
              >
                Browse Digital Assets <ArrowRightIcon size={16} />
              </Link>
              <Link
                href="/ebooks"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-lg border border-white/25 px-7 text-base font-semibold whitespace-nowrap text-white transition-colors hover:border-white/50 hover:bg-white/5"
              >
                Browse Ebooks
              </Link>
            </div>
          </div>
          <Mosaic products={all} />
        </div>
      </section>

      {/* Mission */}
      <section aria-labelledby="mission-title" className="container-page py-20 sm:py-24">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div>
            <p className="text-sm font-semibold tracking-wide text-aura-600 uppercase">What we do</p>
            <h2
              id="mission-title"
              className="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[40px]"
            >
              Tools and guides for people who&apos;d rather be doing the work.
            </h2>
          </div>
          <div className="space-y-5 text-[18px] leading-relaxed text-ink-700">
            <p>
              DG AURA offers two collections:{" "}
              <Link href="/digital-assets" className="font-semibold text-aura-700 underline underline-offset-4">
                Digital Assets
              </Link>{" "}
              — AI workflows, courses, templates and design resources — and{" "}
              <Link href="/ebooks" className="font-semibold text-aura-700 underline underline-offset-4">
                Ebooks
              </Link>{" "}
              on business, AI and creative work.
            </p>
            <p>
              Every product is a download you keep. There are no subscriptions, no learning platform to log into and no card
              details at checkout.
            </p>
          </div>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-2">
          {collections.map((collection) => (
            <CollectionCard key={collection.slug} collection={collection} />
          ))}
        </div>
      </section>

      {/* Values */}
      <section aria-labelledby="values-title" className="border-y border-line bg-white py-20 sm:py-24">
        <div className="container-page">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold tracking-wide text-aura-600 uppercase">Our promise</p>
            <h2
              id="values-title"
              className="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[40px]"
            >
              What you can count on
            </h2>
          </div>
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map(({ Icon, title, text }) => (
              <li
                key={title}
                className="group relative h-full overflow-hidden rounded-[22px] border border-line bg-paper p-6 transition-shadow hover:shadow-lift"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-aura-400/10 blur-2xl"
                />
                <span
                  aria-hidden="true"
                  className="relative grid size-12 place-items-center rounded-xl bg-ink-950 text-aura-400"
                >
                  <Icon size={22} />
                </span>
                <h3 className="relative mt-5 font-display text-lg font-bold text-ink-950">{title}</h3>
                <p className="relative mt-2 text-[15px] leading-relaxed break-words text-ink-500">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How buying works */}
      <section aria-labelledby="how-title" className="container-page py-20 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wide text-aura-600 uppercase">How buying works</p>
          <h2
            id="how-title"
            className="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-ink-950 sm:text-[40px]"
          >
            Simple, and checked by a real person
          </h2>
          <p className="mt-3 text-[17px] text-ink-500">
            Every order is for one product. You pay by bank transfer and a member of our team checks it.
          </p>
        </div>
        <ol className="relative mt-14 grid gap-8 md:grid-cols-4 md:gap-6">
          <span
            aria-hidden="true"
            className="absolute top-7 right-[12%] left-[12%] hidden h-px bg-[linear-gradient(to_right,transparent,var(--color-line-strong)_15%,var(--color-line-strong)_85%,transparent)] md:block"
          />
          {STEPS.map(({ Icon, title, text }, index) => (
            <li key={title} className="relative text-center">
              <span className="relative mx-auto grid size-14 place-items-center rounded-2xl bg-white text-aura-600 shadow-lift ring-1 ring-line">
                <Icon size={24} />
                <span
                  aria-hidden="true"
                  className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink-950 text-xs font-bold text-white"
                >
                  {index + 1}
                </span>
              </span>
              <h3 className="mt-5 font-display text-lg font-bold text-ink-950">{title}</h3>
              <p className="mx-auto mt-2 max-w-[240px] text-[15px] text-ink-500">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Closing band */}
      <section aria-labelledby="cta-title" className="container-page pb-20 sm:pb-24">
        <div className="on-dark relative isolate overflow-hidden rounded-[28px] bg-ink-950 px-7 py-12 text-white sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-aura-400/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 left-10 -z-10 size-72 rounded-full bg-violet-glow/25 blur-3xl"
          />
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <h2 id="cta-title" className="text-[28px] leading-tight font-extrabold text-white sm:text-[36px]">
                Not sure where to start?
              </h2>
              <p className="mt-3 max-w-lg text-[17px] text-white/70">
                Email us what you&apos;re working on and we&apos;ll point you to the right product.{" "}
                {SUPPORT_RESPONSE_NOTE.replace(/\s*\([^)]*\)/, "")}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex h-12 max-w-full items-center gap-2 rounded-lg bg-white px-5 font-semibold break-all text-ink-950 hover:bg-aura-50"
              >
                <MailIcon size={18} /> {SUPPORT_EMAIL}
              </a>
              <Link
                href="/contact"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-lg border border-white/25 px-7 text-base font-semibold whitespace-nowrap text-white transition-colors hover:border-white/50 hover:bg-white/5"
              >
                Contact page
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Bento mosaic of real product covers (decorative; the products are linked from the catalog). */
function Mosaic({ products }: { products: CardProduct[] }) {
  const items = products.slice(0, 6);
  if (items.length < 3) return null;
  return (
    <div aria-hidden="true" className="grid grid-cols-3 gap-3 sm:gap-4">
      {items.map((product, index) => (
        <div
          key={product.id}
          className={`overflow-hidden rounded-2xl border border-white/10 shadow-[0_30px_60px_-24px_rgb(0_0_0/0.7)] ${
            index === 0 ? "col-span-2 row-span-2" : ""
          } ${index > 2 ? "hidden sm:block" : ""}`}
        >
          <ProductCover
            path={product.cover_image_path}
            title={product.title}
            subcategorySlug={product.subcategory_slug}
            subcategoryName={product.subcategory_name}
            rootSlug={product.root_category_slug}
            className={index === 0 ? "h-full min-h-full" : "aspect-[4/3]"}
            sizes={index === 0 ? "(min-width: 1024px) 30vw, 66vw" : "(min-width: 1024px) 15vw, 33vw"}
            priority={index < 3}
            decorative
          />
        </div>
      ))}
    </div>
  );
}

const COLLECTION_TEXT: Record<RootSlug, string> = {
  "digital-assets": "AI workflows, courses, templates and design resources.",
  ebooks: "Practical, focused reads on business, AI and creative work.",
};

/** One collection, with its real subcategories and product counts. */
function CollectionCard({ collection }: { collection: Collection }) {
  const root = ROOTS[collection.slug];
  const isEbooks = collection.slug === "ebooks";
  const Icon = isEbooks ? BookOpenIcon : LayersIcon;
  const total = collection.products.length;
  const thumbs = collection.products.slice(0, 3);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[28px] border border-line bg-white shadow-card transition-shadow hover:shadow-lift">
      {thumbs.length > 0 ? (
        <div
          aria-hidden="true"
          className={`relative grid grid-cols-3 gap-2 p-3 ${isEbooks ? "bg-[#F3EBDD]" : "bg-[#DDF3EF]"}`}
        >
          {thumbs.map((product) => (
            <div key={product.id} className="overflow-hidden rounded-xl ring-1 ring-ink-950/5">
              <ProductCover
                path={product.cover_image_path}
                title={product.title}
                subcategorySlug={product.subcategory_slug}
                subcategoryName={product.subcategory_name}
                rootSlug={product.root_category_slug}
                sizes="(min-width: 768px) 15vw, 33vw"
                decorative
              />
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex flex-1 flex-col p-7">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 className="flex items-center gap-2.5 font-display text-2xl font-bold text-ink-950">
            <Icon size={24} className="text-aura-600" /> {root.name}
          </h3>
          <span className="tabular rounded-full bg-paper px-3 py-1 text-sm font-semibold whitespace-nowrap text-ink-700 ring-1 ring-line">
            {total} {total === 1 ? "product" : "products"}
          </span>
        </div>
        <p className="mt-2 text-ink-500">{COLLECTION_TEXT[collection.slug]}</p>
        {collection.subcategories.length > 0 ? (
          <ul className="mt-5 flex flex-wrap gap-2">
            {collection.subcategories.slice(0, 8).map((sub) => (
              <li key={sub.slug}>
                <Link
                  href={`${root.path}?subcategory=${sub.slug}`}
                  className="relative z-10 inline-flex h-8 items-center rounded-full border border-line-strong px-3 text-sm text-ink-700 hover:border-ink-300 hover:text-ink-950"
                >
                  {sub.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          href={root.path}
          className="mt-6 inline-flex items-center gap-1.5 font-semibold text-aura-700 after:absolute after:inset-0 hover:text-ink-950"
        >
          Explore {root.name}{" "}
          <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
}
