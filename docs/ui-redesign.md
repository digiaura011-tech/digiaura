# Storefront UI redesign — integration report

Date: 2026-12-29 · Scope: customer-facing storefront only · Status: done in the working
tree, **not committed**. A full pre-change copy of the project is at
`D:\Abdul Ahad\digiaura-main-backup-2026-12-29`.

The new design comes from the DG AURA design template (`D:\Abdul Ahad\website templat`)
and is adapted to this codebase. Tokens and components are in
[`design-system.md`](design-system.md).

## 1. Ground rules followed

- **Presentation only.** No changes to `lib/` (except `lib/markdown.ts`, see §2), `actions/`, `app/api/`, `app/admin/`,
  `supabase/`, `tests/`, `scripts/`, `proxy.ts`, `next.config.ts`, `package.json` or
  `package-lock.json`. No new dependencies.
- **Spec scope unchanged** (`specs.md` §3, FR-1–FR-5):
  - the same routes and the five-item nav;
  - Home is still brand intro + featured Offer + newest 8;
  - Contact still has no form;
  - the legal wording is untouched ("Draft policy" stays).

  Template features outside the spec were **not** ported: cart, `/search` page,
  subcategory routes, FAQ, testimonials and the moving product wall.
- **No invented content.** No ratings, reviews, sales numbers or badges. The only new copy
  restates spec facts: bank transfer → upload proof → admin verifies → download link by
  email within 24 hours.

Because no requirement, flow or acceptance criterion changes, `specs.md`, `plan.md` and
`task.md` were not version-bumped. If the owner wants the redesign traced as a task
(for example under M7), add a `task.md` entry pointing to this file.

## 2. Existing system review (summary)

- **Stack:** Next.js 16.5 App Router (webpack build, `output: "standalone"`), React 19.3,
  Tailwind v4 via `@tailwindcss/postcss`, Supabase (publishable key for catalog reads,
  service role for orders and admin), Resend, Cloudflare Turnstile.
- **Storefront** (`app/(store)`):
  - Home, the two listings (one shared `CatalogListing`), product, checkout (one client
    `CheckoutFlow`, about 1,050 lines), account, login / forgot / reset, about, contact
    and 3 legal pages.
  - The admin (`app/admin`, MFA-gated) is separate and out of scope.
- **Safeguards honoured by the redesign:**
  - the smoke tests count exactly 5 `<a>` in `nav[aria-label="Primary"]`;
  - the newest section must not contain the offer;
  - listing sort order is checked by the first position of product titles in the HTML, so
    no titles are rendered in listing heroes;
  - checkout SSR must contain no order reference;
  - the CSP has `font-src 'self'`, so fonts are self-hosted.
- **Fixed after review (requested by the user):** seed descriptions start with `# Title`,
  so product and Home pages showed the title twice and rendered a second `<h1>`.
  `lib/markdown.ts` now drops a first-line heading that repeats the product title, and
  shifts description headings below the page heading (`baseHeadingLevel`: 3 on the
  product page, 4 in the offer card). Stored descriptions are unchanged, and sanitising
  is unchanged (rehype-sanitize). Covered by `tests/unit/markdown.test.ts` (9 tests).
- **Observation (pre-existing, not changed):**
  - `notFound()` on dynamic routes streams the 404 UI. The status is 404 and `noindex` is
    set, but the server HTML body is empty until JavaScript runs. This is Next.js
    behaviour; it was the same before.

## 3. Changed files

**Shared (new look on every storefront page)**

| File | Change |
|---|---|
| `app/globals.css` | Design tokens, base styles, component classes; `markdown-body` restyled (same selectors) |
| `app/layout.tsx` | Self-hosted Inter + Plus Jakarta Sans via `next/font/local` |
| `app/fonts/*` (new) | Two variable WOFF2 files (~75 KB) + OFL licence |
| `app/(store)/layout.tsx` | Skip-to-content link; `<main id="main">` |
| `components/site-header.tsx`, `nav-links.tsx` | Sticky dark header, brand mark, same five nav links, "My account" link outside the nav |
| `components/site-footer.tsx` | Dark footer with the same content plus an Explore list |
| `components/product-card.tsx` | New card design; same data and link |
| `components/product-cover.tsx` | Uploaded images unchanged; generated, category-themed cover when there is none; optional props only |
| `components/ui/icons.tsx`, `ui/brand-mark.tsx` (new) | Inline SVG icons and logo mark |

**Pages**

| File | Change |
|---|---|
| `app/(store)/page.tsx` | Dark hero with trust points and a decorative 3-cover showcase (from the newest products already loaded); "How buying works" strip |
| `components/offer-section.tsx` | Large offer card, gold "Limited-time bundle" tag, accessible name on the cover link |
| `components/catalog/catalog-listing.tsx`, `filter-bar.tsx` | Dark header band, filter card, grid. Filter-bar logic and attributes are identical |
| `app/(store)/product/[slug]/page.tsx` | Tinted band, large cover card, sticky purchase card, buying steps |
| `app/(store)/checkout/[slug]/page.tsx`, `components/checkout/checkout-flow.tsx` | Step cards with icons, dark reference panel, copy buttons, gold exact-amount notice, sticky order summary (desktop). Two optional display-only fields (`subcategorySlug`, `rootCategorySlug`) colour the cover; only `{ slug }` is sent to `startOrder`, as before |
| `app/(store)/account/page.tsx` | Dark header, order cards, status pills with icon + the same text |
| `app/(store)/login`, `forgot-password`, `reset-password` + `components/auth/auth-shell.tsx` (new) | Form card next to a dark brand panel (desktop) |
| `components/auth/*-form.tsx`, `logout-button.tsx` + `store-form-styles.ts` (new) | Style import only; `form-fields.ts` is kept for the admin |
| `app/(store)/about`, `contact` | Hero and cards; every original sentence kept |
| `components/legal-page.tsx` | Hero, policy tabs, sticky "On this page" built from the existing headings. The three legal page files are unchanged |
| `app/not-found.tsx`, `app/(store)/product/[slug]/not-found.tsx`, `app/(store)/checkout/[slug]/not-found.tsx`, `components/not-found-content.tsx` (new) | Styled 404. Product and checkout 404s render inside the store layout (header and footer, as before); unmatched URLs get their own header and footer |
| `lib/markdown.ts` | Optional `title` (drop repeated leading title heading) and `baseHeadingLevel` (one `<h1>` per page); sanitising unchanged |
| `tests/unit/markdown.test.ts` (new) | 9 tests: title stripping, heading shift, sanitising still blocks script / `javascript:` / `onerror` |
| `docs/design-system.md`, `docs/ui-redesign.md` (new) | Documentation |

## 4. Verification

The real storefront ran locally against a local stand-in for Supabase. It is a scratch
script outside the repository, serving the `specs.md` §10 seed catalog with dummy keys.
It never contacted the Cloud project.

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | Clean (same as before) |
| `npx vitest run` | 16 files / **193 tests pass** (the original 184 + 9 new Markdown tests) |
| `npm run build` (webpack + standalone copy) | Succeeds, same route list plus `/_not-found` |
| `scripts/smoke-storefront.sh` on the production standalone build (CI env values) | **127 / 127 pass** (same count as the last green CI run) |
| Checkout smoke strings (`smoke-checkout.sh` needle list; the script itself needs `psql`) | All present; `noindex` kept; no order reference in SSR; `$49.00` page OK |
| Behaviour audit: TypeScript-AST comparison of every changed file with the backup, ignoring `className`/`style` | Non-markup code, JSX attributes (`name`, `id`, `htmlFor`, `aria-*`, `href`, `type`, handlers) and conditional branches are identical, except the additive items listed in §3 |
| Browser flow: checkout reference created after mount; empty submit shows the same 7 messages and `aria-invalid` fields; copy buttons present | Pass |
| axe-core WCAG 2.2 AA, 19 pages × 3 widths (1440 / 820 / 390) | **0 violations** (after fixing the Home `dl` markup and the offer cover-link name; the latter was a pre-existing issue) |
| Horizontal overflow / page errors, same matrix | None |

Before and after screenshots (desktop + mobile, 18 pages each) are kept outside the repo
at `D:\Abdul Ahad\digiaura-redesign-screenshots\{before,after}`.

**Not run here:**
- `smoke-storefront-states.sh` and the full `smoke-checkout.sh` (they need a real
  Postgres via `psql`);
- the RLS suite and `test:checkout` (Supabase CLI);
- Lighthouse (`scripts/check-lighthouse.mjs`).

CI runs all of them on push.

## 5. Recommendations

1. Push on a branch (for example `feat/storefront-redesign`) so CI runs the full
   pipeline, including Lighthouse ≥ 85 and the DB-backed smoke tests, before merging to
   `main`.
2. Check the admin once: it now uses the new font; colours are unchanged.
3. Upload real cover images in the admin. The generated covers are a fallback only.

---

## Round 2 — full template parity (2026-12-30)

The owner asked for every page to be a copy of the template (`D:\Abdul Ahad\website templat`) and approved going beyond the original spec where needed ("Match the template fully"). specs.md v1.7 records the changes.

**What changed**
- Header: logo (→ Home), Digital Assets · Ebooks · About · Contact, search box (GET `/search?q=`), My account; dark over hero pages, white on product/login pages and after scrolling; mobile menu includes Home.
- Footer: Shop / Company / Information columns.
- Home: hero with search + product showcase wall (pause button, reduced-motion aware), trust strip, collection cards, Newest products, category rows, Offer band, How it works, Why DG AURA, FAQ, help banner. Real published products only; empty rows hide.
- Listings: dark header band, sticky subcategory chips with counts + sort, filter sidebar (keyword, price quick ranges, min/max; bottom sheet on mobile), active filter tags. Same URL parameters and query.
- New `/search` (both roots, `noindex`).
- Product: type band, quick facts, purchase card, How buying works, What's included list, Good to know, You might also like, mobile buy bar.
- Checkout: own minimal layout (`app/(checkout)`), steps card, bank-transfer card with per-row copy buttons, proof step revealed by "I've made the transfer" (fields are always server-rendered), 6-box code input over the same `#otp` input, Your order sidebar.
- About, Contact (+FAQ), legal, login/forgot/reset, account and 404 in the template layout.
- Shared FAQ: `components/faq.tsx` (answers restate real behaviour: 48 h purge, 90-day / 50-download links; `tests/unit/faq.test.ts` keeps the numbers in sync).

**Deliberate differences from the template** — real data instead of "Sample …" items; "Newest products" instead of "Featured products" (no featured flag in the DB); the featured offer keeps its spec section; legal pages keep the real policy text, "Terms of Service" and "Draft policy"; checkout keeps the exact-USD notice, the delivery wording, real payment methods and the real Turnstile widget; footer keeps Login; 404 lists no products (its content is embedded in every page payload).

**Verification (production build against the local Supabase stand-in)**
- `npm run lint` clean, `tsc --noEmit` clean, `npm run build` OK, vitest 201/201.
- `scripts/smoke-storefront.sh`: 130/130 (nav/home checks updated for the new header; contact "no form" check now asserts no POST/email form).
- `scripts/smoke-checkout.sh` needles (updated to the new headings): all 22 present on the SSR checkout HTML; `noindex`; no DGA reference in SSR. The DB-dependent part was not run (no psql here) — CI runs it.
- Browser checkout check: reference appears after mount, copy buttons work, empty submit → the same 7 messages and 7 invalid fields.
- axe WCAG 2.2 AA: 0 violations on 19 routes at 1440/820/390 px, no overflow, no page errors.
- Logic audit vs the backup: handlers, server actions, validation, URL params and data loading unchanged; additions are display state only. One data read added: My account also selects `cover_image_path` for thumbnails.
