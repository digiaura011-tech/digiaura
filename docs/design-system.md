# DG AURA — Storefront design system

Status: introduced with the storefront UI redesign (2026-12-29). Presentation layer
only. No routes, data, server actions or business rules changed (see
[`ui-redesign.md`](ui-redesign.md)). Stack stays as `specs.md` §2: Tailwind CSS v4,
no new runtime dependencies.

## 1. Principles

- **Dark brand chrome, light content.** The header, footer and hero bands are dark
  ink, with a soft teal/violet "aura" glow. Product content sits on a warm off-white
  page with white cards, for readability and trust.
- **Honest by design.** No ratings, sales counters, testimonials or countdowns. The
  only reassurance copy restates the spec: manual bank transfer, an admin verifies the
  proof, and the download link arrives by email within 24 hours of order submission.
- **Data-driven.** Every product visual comes from the database row (cover image,
  title, subcategory). When there is no cover image, a generated cover is coloured by
  the subcategory's family.
- **Accessible.** WCAG 2.2 AA contrast, visible focus ring (`aura-600`, `aura-400` on
  dark), skip link, one `h1` per page, status shown as text plus colour, and
  reduced-motion honoured globally.

## 2. Tokens (`app/globals.css`, `@theme`)

| Token | Value | Use |
|---|---|---|
| `ink-950` / `ink-900` / `ink-800` | `#0b0e17` / `#121726` / `#1c2233` | Dark chrome, headings, dark buttons |
| `ink-700` / `ink-500` / `ink-300` | `#2a3142` / `#5b6478` / `#a3aab8` | Body text, secondary text, text on dark |
| `paper` | `#fafaf7` | Page background |
| `line` / `line-strong` | `#e7e6e0` / `#d4d2c9` | Card borders, input borders |
| `aura-600` / `aura-700` | `#0f766e` / `#0b5e58` | Primary buttons, links, focus (AA on white) |
| `aura-400` / `aura-100` / `aura-50` | `#2dd4bf` / `#d5f1ec` / `#effaf8` | Accents on dark, soft fills |
| `violet-glow` | `#7c6cf2` | Hero glow only |
| `gold-400` / `gold-100` / `gold-700` | `#f5b544` / `#fdf0cf` / `#8a5a00` | Offer / compare-at price emphasis |
| `shadow-card` / `shadow-lift` | — | Resting / hover elevation |
| `font-sans` / `font-display` | Inter / Plus Jakarta Sans | Body / headings |

Fonts are **self-hosted** variable WOFF2 files in `app/fonts/` (SIL OFL 1.1, licence in
`app/fonts/LICENSE-OFL.txt`) and loaded with `next/font/local`. They come from the
same origin, so the CSP `font-src 'self'` holds and no third-party request is made.

Tailwind's default `stone`/`amber` palettes are still available. The admin area keeps
using them, so it is visually unchanged apart from the font.

## 3. Component classes (`@layer components`)

| Class | Purpose |
|---|---|
| `container-page` | 1200 px max width, 20 px / 32 px gutters |
| `eyebrow` | Small uppercase label above headings (teal; light teal inside `.on-dark`) |
| `btn` + `btn-primary` / `btn-dark` / `btn-secondary` / `btn-on-dark` (+ `btn-lg`, `btn-sm`) | Buttons and button-styled links |
| `link` | Inline text link |
| `card` | White, 22 px radius, hairline border, `shadow-card` |
| `field-label` / `field-input` / `field-hint` | Form controls with a 4 px focus ring |
| `hero-dark` | Dark band with aura glow (`h1`/`h2` white inside) |
| `on-dark` | Marks a dark region: lighter focus ring and eyebrow |
| `tabular` | Tabular numerals for prices and references |
| `markdown-body` | Sanitised Markdown (descriptions, offer). Restyled, same selectors |

## 4. Shared components

| Component | Notes |
|---|---|
| `components/site-header.tsx` | Sticky dark bar, brand mark, `nav[aria-label="Primary"]` with **exactly the five spec links** (AC-1; the smoke test counts `<a>` inside it). "My account" is outside the nav. On phones the nav becomes a horizontal scroll row. |
| `components/nav-links.tsx` | Same `PRIMARY_NAV` source and `aria-current` logic; pill styling. |
| `components/site-footer.tsx` | Dark footer: brand, Explore (the five pages), Information (Terms / Privacy / Refund Policy / Login), Support email and response note, copyright, delivery wording. |
| `components/ui/brand-mark.tsx` | Original SVG mark (aura ring); per-instance gradient id via `useId`. |
| `components/ui/icons.tsx` | Inline SVG icon set (Lucide style, ISC). Decorative, `aria-hidden`. |
| `components/product-cover.tsx` | Uploaded cover → `next/image` (unoptimized), unchanged. No image → generated cover themed by subcategory family (below). Narrow boxes (≤ 9 rem, e.g. admin thumbnails) switch to icon-only via a container query. New optional props: `subcategorySlug`, `subcategoryName`, `rootSlug`, `compact`. |
| `components/product-card.tsx` | Inset cover, category line, title, two-line tagline, price + compare-at, arrow affordance; lift on hover (disabled under reduced motion). |

### Generated cover families (no uploaded image)

| Family | Subcategory slugs | Look |
|---|---|---|
| Workflow | `ai-workflows` | Deep teal, workflow icon |
| Tool | `ai-tools`, `plugins` | Navy/blue, chip icon |
| Learning | `courses`, `tutorials-guides` | Indigo/violet, cap icon |
| Template | `templates` | Mint, layout icon |
| Design | `design-assets`, `mockups`, `psds`, `pngs`, `icons`, `fonts`, `textures`, `text-effects` | Lavender, palette icon |
| Resource | `other-digital-resources`, any other Digital Assets slug | Warm amber, package icon |
| Ebook | any Ebooks subcategory | Soft coral, book icon |

Subcategories are admin-managed. A new slug needs no code change: it falls back to its
root's family.

## 5. Page patterns

Each page's layout is described in [`ui-redesign.md`](ui-redesign.md) §4.
