"use client";

import Link from "next/link";
import { useState } from "react";
import { formatUsd } from "@/lib/site";
import type { HomeProduct } from "@/lib/home-data";
import { ProductCover } from "@/components/product-cover";
import { PauseIcon, PlayIcon } from "@/components/ui/icons";
import { KIND_STYLE, kindOf } from "@/components/home/kind";

/** Each column copy needs enough tiles to cover the wall height for a seamless loop. */
const MIN_TILES_PER_COLUMN = 5;

function fillColumn(col: HomeProduct[]): HomeProduct[] {
  if (col.length === 0) return col;
  const out: HomeProduct[] = [];
  while (out.length < MIN_TILES_PER_COLUMN) out.push(...col);
  return out;
}

/**
 * Hero showcase (design template): a tilted wall of real published products
 * in three columns that drift slowly in opposite directions. Decorative for
 * keyboard and screen-reader users (every product is also listed below).
 * WCAG 2.2.2: pauses on hover and with the Pause button; with reduced motion
 * it does not move.
 */
export function HeroWall({ products }: { products: HomeProduct[] }) {
  const [paused, setPaused] = useState(false);
  const cols = [0, 1, 2].map((c) => fillColumn(products.filter((_, i) => i % 3 === c)));
  const newest = products[0];

  if (products.length < 3)
    return (
      <div aria-hidden="true" className="relative hidden h-[560px] grid-cols-3 gap-4 lg:grid">
        {[0, 1, 2].map((c) => (
          <div key={c} className={`space-y-4 ${c === 1 ? "pt-16" : ""}`}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-[4/3] rounded-2xl bg-white/[0.06]" />
            ))}
          </div>
        ))}
      </div>
    );

  return (
    <>
      {/* Desktop: tilted, drifting wall that runs off the right edge */}
      <div className="relative hidden h-[600px] lg:block">
        <div
          aria-hidden="true"
          data-paused={paused || undefined}
          className="hero-wall absolute inset-y-[-120px] right-[-22vw] left-[-40px] [mask-composite:intersect] [mask-image:linear-gradient(to_bottom,transparent,black_16%,black_84%,transparent),linear-gradient(to_right,transparent,black_14%)]"
        >
          <div className="grid h-full grid-cols-3 gap-5 [transform:perspective(1600px)_rotateX(18deg)_rotateY(-14deg)_rotateZ(8deg)] [transform-origin:30%_50%]">
            {cols.map((col, c) => (
              <div key={c} className="relative overflow-hidden">
                <div
                  className={`hero-wall-track flex flex-col gap-5 ${c === 1 ? "hero-wall-down" : "hero-wall-up"}`}
                  style={{ animationDuration: `${52 + c * 8}s` }}
                >
                  {/* Two copies of the column, so the loop is seamless */}
                  {[...col, ...col].map((p, i) => (
                    <WallTile key={`${p.id}-${i}`} product={p} eager={i < 2} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {newest ? (
          <Link
            href={`/product/${newest.slug}`}
            className="absolute bottom-6 left-0 z-10 flex max-w-[300px] items-center gap-3 rounded-2xl border border-white/10 bg-ink-900/95 p-3 pr-5 text-white shadow-[0_24px_50px_-20px_rgb(0_0_0/0.8)] transition-colors hover:border-white/25"
          >
            <span className="w-16 shrink-0 overflow-hidden rounded-lg">
              <ProductCover
                path={newest.cover_image_path}
                title={newest.title}
                subcategorySlug={newest.subcategory_slug}
                subcategoryName={newest.subcategory_name}
                rootSlug={newest.root_category_slug}
                compact
                decorative
                sizes="64px"
                className="aspect-[4/3] w-full"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold tracking-wide text-aura-400 uppercase">Just added</span>
              <span className="mt-0.5 block truncate text-sm font-semibold">{newest.title}</span>
              <span className="tabular block text-sm text-white/70">{formatUsd(newest.price_usd)}</span>
            </span>
          </Link>
        ) : null}

        <button
          type="button"
          onClick={() => setPaused((v) => !v)}
          aria-pressed={paused}
          className="absolute right-0 bottom-6 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-ink-900/90 px-3 py-1.5 text-xs font-semibold text-white/80 transition-colors hover:text-white motion-reduce:hidden"
        >
          {paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
          {paused ? "Play showcase" : "Pause showcase"}
        </button>
      </div>

      {/* Tablet and phone: a still, edge-to-edge strip of products */}
      <div className="-mx-5 min-w-0 sm:-mx-8 lg:hidden">
        <ul
          className="grid auto-cols-[46%] grid-flow-col gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:auto-cols-[30%] sm:px-8"
          aria-label="A few of our products"
        >
          {products.slice(0, 8).map((p) => (
            <li key={p.id}>
              <Link href={`/product/${p.slug}`} className="block overflow-hidden rounded-xl border border-white/10 bg-ink-900">
                <ProductCover
                  path={p.cover_image_path}
                  title={p.title}
                  subcategorySlug={p.subcategory_slug}
                  subcategoryName={p.subcategory_name}
                  rootSlug={p.root_category_slug}
                  decorative
                  sizes="(min-width: 640px) 30vw, 46vw"
                  className="aspect-[4/3] w-full"
                />
                <span className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="truncate font-semibold text-white">{p.title}</span>
                  <span className="tabular shrink-0 text-white/70">{formatUsd(p.price_usd)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function WallTile({ product, eager }: { product: HomeProduct; eager: boolean }) {
  const s = KIND_STYLE[kindOf(product)];
  return (
    <Link
      href={`/product/${product.slug}`}
      tabIndex={-1}
      className="group block overflow-hidden rounded-2xl border border-white/10 bg-ink-900 shadow-[0_30px_60px_-24px_rgb(0_0_0/0.7)] transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-white/30"
    >
      <ProductCover
        path={product.cover_image_path}
        title={product.title}
        subcategorySlug={product.subcategory_slug}
        subcategoryName={product.subcategory_name}
        rootSlug={product.root_category_slug}
        decorative
        priority={eager}
        sizes="(min-width: 1024px) 260px, 1px"
        className="aspect-[4/3] w-full"
      />
      <span className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold tracking-wide uppercase" style={{ color: s.accent }}>
            {s.label}
          </span>
          <span className="block truncate text-sm font-semibold text-white">{product.title}</span>
        </span>
        <span className="tabular shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-white">
          {formatUsd(product.price_usd)}
        </span>
      </span>
    </Link>
  );
}
