# DG AURA — Digital Products Store

## Software Specification Document

**Version:** 1.6 (checkout errata: nullable customer fields for pre-created `awaiting_payment` orders, E3/E4 retry counter, checkout helper RPCs)
**Date:** 2026-12-17
**Status:** ✅ Approved (v1.1) — v1.2 = consistency fixes; v1.3 = hosting-constraint errata; v1.4 = actual Hostinger resources & deployment verification; v1.5 = five-page storefront + database-driven categories; v1.5.1 = T0.9 deployment-spike waiver (deployment checks move to first deploy/M8); v1.5.2 = `products_public` view exposes `products.sort_order` so listing sorts can use the FR-1.6 tiebreaker; v1.6 = checkout errata (pre-created orders, retry counter)
**Domain:** `digiaura.digital` *(confirmed)*

### Revision history

| Ver. | Date | Changes |
|---|---|---|
| 1.0 | 2026-10-13 | Initial draft |
| 1.1 | 2026-10-13 | Review fixes: **M1** admin auth model rewritten (app_metadata role, MFA, checkout block); **M2** order writes service-role only, server-side pricing; **M3** `awaiting_payment` order pre-created, `order_no` shown as bank reference; **M4** Supabase Free plan budget with file caps and upgrade triggers; **M5** custom SMTP (Resend) for auth emails, domain corrected; **M6** idempotency via conditional update on pre-created order + compensation rules; **M7** email OTP at checkout + Turnstile + rate limits; **M8** single 24-hour wording. **S1–S9** download route, direct-to-storage uploads, Hostinger notes, data-model corrections, race-safe review, duplicate-transaction control, sanitization, exact-USD rule, middleware guidance. Minor: legal pages, password change, empty states, `/` renders Workflow, SEO/noindex, data retention, admin UX, expanded acceptance criteria. |
| 1.2 | 2026-10-13 | Consistency errata vs. plan/task: FR-4.1 order creation moved to a post-mount `startOrder` server action (no DB writes during render); Resend ceiling corrected to ~20 orders/day (4 locations); Appendix A §6 purge mechanism → `/api/cron/hourly`; errata note for plan-added objects (`otp_codes`, `rate_limits`, bucket-level limits, global OTP cap, token expiry/cap, E3/E4 retry). |
| 1.3 | 2026-12-15 | **Hostinger hosting-constraint errata** — deployment model (Hostinger GitHub deploy primary: Hostinger builds and serves the app; CI-built `.zip` fallback only if prebuilt output is accepted); runtime limits in R1/assumption 8 (one long-running process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers); Node 22 LTS + Next 16.x pins with `next build --webpack` fallback; scheduled GitHub Actions cron primary (bounded batches, well under 120 s, idempotent, plus daily keep-alive); Environments/staging definition; direct-to-storage admin uploads; sharp decompression-bomb guards + 1200 px WebP cover pipeline (`next/image` unoptimized); new env vars and build-time `NEXT_PUBLIC_*` note; `/api/download` redirect-only note. |
| 1.4 | 2026-12-15 | **Actual Hostinger resources recorded** — 1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, PHP workers 20 (not applicable to Node.js), 100 GB/month bandwidth, Singapore; `output: "standalone"`. Manual 24-hour delivery clarified: no automated delivery scheduler, hourly **maintenance** work (cleanup, orphan uploads, failed email retries) via GitHub Actions. Deployment spike (T0.9) acceptance checks added: production build, startup, standalone deployment, RAM under load, concurrent customer/admin requests, complete 5 MB screenshot, no unexpected restarts, 40-process-limit behaviour. AC-13 expanded; R1/assumption 8/§7 updated. |
| 1.5 | 2026-12-17 | **Storefront & data-driven catalog** — navigation reduced to five pages (`Home · Digital Assets · Ebooks · About · Contact`); `/` is a real homepage (brand intro, featured offer, newest 8 products) instead of the Workflow page. New `categories` table (self-referencing, max depth 2) replaces the hardcoded `products.category` enum; two fixed roots (Digital Assets, Ebooks) with admin-managed subcategories. Listings gained **search, subcategory filter, price range and sorting** (newest default) on one reusable listing component; `/product/[slug]` covers both roots. Offer is no longer a category — it becomes `products.is_featured_offer` (+ partial unique index, compare-at price kept) and is promoted on Home. Courses become a Digital Assets subcategory (still downloadable, no LMS). New `/about`, `/contact`; 301 redirects for `/workflow`, `/ebook`, `/course`, `/offer`. New admin Category Management (FR-6.8); category deactivation hides its products. Migration/backfill for existing products, RLS/view updates, seed catalog, risks R11–R13 and acceptance criteria expanded to **AC-1–AC-21** (the earlier M1/M2/checkout/duplicate-transaction tests are preserved inside AC-17). |
| 1.5.1 | 2026-12-17 | **T0.9 deployment-spike waiver (owner decision):** the Hostinger deployment spike is skipped. The deployment checks specified in v1.4 (production build, startup, standalone static copy, RAM under load, concurrent requests, complete 5 MB screenshot upload, no unexpected restarts, 40-process behaviour) are verified on the real application at first Hostinger deployment / M8 before launch. Assumption 8, R1, R12 and AC-21 updated to drop the T0.9 gate; no functional requirement changed. |
| 1.5.2 | 2026-12-17 | **Errata (no requirement change):** `products_public` now also exposes `products.sort_order` (migration `0005_products_public_sort_order.sql`, appended to the view definition in Appendix A §8c). FR-1.6 requires `products.sort_order` as the first tiebreaker for listing sorts, but the v1.5 view omitted the column; the added column makes the single-view query implement FR-1.6 exactly (primary sort, then `sort_order`, `created_at desc`, `id`). |
| 1.6 | 2026-12-17 | **Checkout errata (no requirement change):** FR-4.1 pre-creates an `awaiting_payment` order at checkout open, before the customer has an account or has filled Section C, so the §5 `orders` columns `user_id`, `full_name`, `email` and `phone` are **nullable while `status = 'awaiting_payment'`** and become required on submission (check constraint `orders_submitted_required`, migration `0006_checkout_precreated_order.sql`). The same migration adds `delivery_email_attempts` (counter for the hourly ≤3 E3/E4 retry, plan.md §3) and three service-role-only helper RPCs used by checkout: `admin_email_blocked(email)` (FR-4.5 admin-email block), `auth_user_id_by_email(email)` (existing-account lookup without enumeration) and `otp_claim_attempt(order, email)` (atomic increment-and-check of the 5 verification attempts, FR-4.6). Appendix A §5 conditional update now claims a guest order at submit (`and (user_id is null or user_id = $user_id)`). |
| 1.7 | 2026-12-30 | **UI redesign (owner-approved, presentation only — docs/ui-redesign.md):** header = logo (→ Home) + four section links + search box + My account; new `/search` page (same listing contract, both roots, `noindex`); Home gains the template sections (showcase wall, collection cards, category rows, How it works, Why DG AURA, FAQ); product page gains quick facts, Good to know, You might also like and a mobile buy bar; Contact gains an FAQ (still no form); checkout uses a stepped layout with every Section A/B/C field still present; 404 has a search box. No change to data, orders, payment, delivery or security rules. |

---

## 1. Overview

### 1.1 Purpose

DG AURA is a web application for selling digital products in two catalog families — **Digital Assets** (design assets, templates, plugins, AI tools/workflows, tutorials, courses, other digital resources) and **Ebooks** — plus one featured **Offer/deal** promoted on the homepage. Customers browse a searchable, filterable catalog, open a checkout which pre-creates an order (giving them a **bank-transfer reference number**), pay manually via bank transfer, and submit proof of payment (screenshot + transaction ID) with their contact details — creating an account and being logged in during the same step, after verifying their email with a one-time code. An admin reviews the payment; upon approval the system automatically emails the customer a secure download link for the purchased product — with a single, consistent promise: **delivery within 24 hours of order submission**.

The catalog is **database-driven**: the two root categories are fixed, but admins create, rename, order, activate and deactivate subcategories without a code change or deployment.

### 1.2 Goals

- Sell digital products with a manual bank-transfer payment flow (no online card gateway).
- Present a clean five-page storefront (**Home · Digital Assets · Ebooks · About · Contact**) where customers can search, filter by subcategory, filter by price and sort — all driven by real database data.
- Let admins own the catalog: create/edit products and manage subcategories entirely from the admin panel.
- Verify each payment manually through an admin dashboard; give customers a bank-reference (`order_no`) for reconciliation.
- Automatically deliver purchased files by email **after manual payment approval**, within the 24-hour commitment (there is **no automated delivery scheduler** — see assumption 5).
- Give customers a simple account area to track order status and download approved products.
- Run on Hostinger (app + domain) with Supabase Cloud (database, auth, file storage).

### 1.3 Target users

| Role | Description |
|---|---|
| **Customer** | Visits the site, browses the five pages, searches/filters the Digital Assets and Ebooks listings, buys one product at a time, submits payment proof, waits for the delivery email, downloads the file. |
| **Admin** | Member of the DG AURA team. Provisioned out-of-band with an `admin` role in `app_metadata` (set only via service role) + mandatory MFA. Logs into `/admin`, reviews payment submissions (with screenshot), approves/rejects them, manages products, **manages subcategories**, and manages payment methods. |

---

## 2. Tech Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | **Next.js** (App Router, TypeScript, current stable release) | Product pages, checkout, account area, admin dashboard |
| Styling | **Tailwind CSS** | Responsive, modern UI |
| Database | **Supabase PostgreSQL** (Free plan at launch — see §8) | Categories, products, orders, payment methods, profiles |
| Authentication | **Supabase Auth** | Customer sign-up at checkout (email OTP verified), sign-in, password reset via **custom SMTP** |
| File storage | **Supabase Storage** (Free plan, see §8) | Payment screenshots (private), product files (private), cover images & logos (public) |
| Transactional email | **Resend** | OTP, order confirmation, approval + delivery link, rejection notice, admin notification |
| Auth email | **Supabase Auth SMTP → Resend SMTP** (`smtp.resend.com`) | Password-reset emails (Supabase's built-in email service is test-only and must not be used) |
| Bot protection | **Cloudflare Turnstile** | Checkout + login forms |
| Hosting | **Hostinger** managed Node.js hosting — current plan: **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** (PHP workers 20 — not used by Node.js; see R1) | Running the Next.js app (Node **22 LTS**, `output: "standalone"`) |
| Markdown safety | **react-markdown + rehype-sanitize** (or DOMPurify) | XSS-safe rendering of admin-entered descriptions |

**Environment variables:**

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY        # server-only: order writes, admin ops, signed URLs, OTP admin, email jobs
RESEND_API_KEY
RESEND_FROM_EMAIL                # "DG AURA <orders@digiaura.digital>"
RESEND_SMTP_USERNAME             # for Supabase custom SMTP (auth emails)
RESEND_SMTP_PASSWORD
ADMIN_EMAILS                     # provisioning allowlist ONLY — never used for authorization
NEXT_PUBLIC_SITE_URL             # https://digiaura.digital
NEXT_PUBLIC_TURNSTILE_SITE_KEY
TURNSTILE_SECRET_KEY
CRON_SECRET                      # shared secret for /api/cron/hourly (GitHub Actions header)
OTP_HMAC_SECRET                  # server-side key for HMAC-hashing OTP codes
COOKIE_SECRET                    # signs the checkout-session cookie (startOrder binding)
EMAIL_DEV_MODE                   # "true" = log emails instead of sending (local dev only)
```

> **M1 note:** `ADMIN_EMAILS` is used solely by the admin-provisioning script to decide who *may be promoted*. It is **never** read by middleware or any authorization check.

> **Build-time note:** `NEXT_PUBLIC_*` variables are **inlined at build time**. On Hostinger (where the server builds the app) they must be set in hPanel **before the first build/deploy** — changing them later requires a rebuild.

---

## 3. Site Map & Navigation

Primary navigation (left to right, fixed order) — **exactly five pages**. Since the UI redesign (2026-12-30, owner-approved, docs/ui-redesign.md) the header shows the **logo (→ Home)** followed by four section links, a **search box** (GET `/search?q=`) and **My account**; the mobile menu lists all five, including Home:

```
[Logo → Home]  Digital Assets  |  Ebooks  |  About  |  Contact   [Search]  [My account]
```

| Route | Page | Notes |
|---|---|---|
| `/` | **Home** (independent page, HTTP 200) | Hero with search and a product showcase wall, trust strip, the two collection cards, **newest published products**, category rows (AI workflows, Ebooks, Courses & templates, Design assets — a row is hidden when it has no products), the **featured Offer** band (if one is published), How it works, Why DG AURA, FAQ and a help banner. Every product shown is a real published product. Logo links to `/`. Never renders a listing page directly. |
| `/digital-assets` | **Digital Assets** listing | All published products whose root category is **Digital Assets**, with search / subcategory / price filters and sorting (FR-1) |
| `/ebooks` | **Ebooks** listing | All published products whose root category is **Ebooks**, same reusable listing component and query contract (FR-1) |
| `/product/[slug]` | Product detail | Cover, sanitized description, price, main + subcategory, **Buy Now** → `/checkout/[slug]`, quick facts, What's included list, How buying works, Good to know (FAQ), You might also like (same subcategory first), mobile buy bar. One page for both roots (FR-3) |
| `/search` | Search results (`noindex`) | The same listing component and query contract as FR-1, across **both** roots (`?q=&subcategory=&min=&max=&sort=`). Not in the sitemap |
| `/checkout/[slug]` | Checkout / payment page | Pre-creates order, shows `order_no` + payment instructions + proof form + OTP (FR-4) |
| `/about` | About | Static informational page |
| `/contact` | Contact | Static informational page (support email + response expectation, order tips, quick links, FAQ). **No contact form in v1** (the header search is the only form) |
| `/login` | Customer login | Turnstile + rate-limited |
| `/forgot-password` | Password reset request | Sent via Supabase custom SMTP (Resend) |
| `/reset-password` | Set new password | Supabase recovery link |
| `/account` | My Account | Order list with status, download buttons, password change (protected, `noindex`) |
| `/admin` | Admin dashboard | Review queue + counters (protected, `noindex`) |
| `/admin/orders/[id]` | Admin order detail | Screenshot, approve/reject (protected) |
| `/admin/products` | Product management | CRUD (protected) |
| `/admin/categories` | **Category management** | Root/subcategory tree CRUD (protected; FR-6.8) |
| `/admin/payment-methods` | Payment method management | CRUD (protected) |
| `/terms`, `/privacy`, `/refund-policy` | Legal pages | Static; **draft wording — requires legal review before launch** (see R10) |
| `/sitemap.xml`, `/robots.txt` | SEO | sitemap lists the five primary pages + published products; robots disallows `/admin`, `/account`, `/checkout` |

**Navigation rules:**
- Subcategories are **never** primary navigation items and never get their own route in v1 — they are filters on the two listing pages (assumption 4).
- The two root categories are fixed: `Digital Assets` and `Ebooks`. Nav labels come from this specification, not from the database, so an admin cannot rename them.

**Legacy route redirects (301, permanent):**

| Old route | Redirect target | Rationale |
|---|---|---|
| `/workflow` | `/digital-assets` | AI Workflows are now a Digital Assets subcategory |
| `/ebook` | `/ebooks` | Listing renamed (singular → plural) |
| `/course` | `/digital-assets?subcategory=courses` | Courses are a Digital Assets subcategory; preserve intent |
| `/offer` | `/` | The featured offer is a Home section now |

Redirects are declared in the Next.js config (or route handlers) so they are permanent, server-side and do not depend on client JavaScript. No old URL may 404.

**SEO:** per-product `<title>`, meta description, and Open Graph tags from title/tagline/cover image; listing pages have their own title/description and canonical URL **without** filter parameters. `noindex` on `/admin`, `/account`, `/checkout`, `/login`. Filtered listing URLs are crawlable but not added to the sitemap.

**Empty states:** both listings and the Home offer section define a friendly empty state ("Products coming soon — contact us at …") rather than a blank grid; a filtered listing with no matches shows "No products match these filters" **plus a reset-filters link**.

**Footer:** contact email and reply time, Shop (Digital Assets, Ebooks, Search), Company (About, Contact, My account, Login) and Information (Terms / Privacy / Refund Policy) columns, copyright, delivery wording.

**404:** "Page not found" with a search box (GET `/search`) and helpful links; it lists no products (the not-found boundary is embedded in every page's payload).

---

## 4. Functional Requirements

### FR-1: Catalog listings (Digital Assets, Ebooks)

- FR-1.1 Two listing pages — `/digital-assets` and `/ebooks` — are built from **one reusable listing component** and one server-side query contract; the root category is the only difference. Each shows a responsive grid of **published** products of that root: cover image, title, short tagline, price in USD (struck-through compare-at price shown when set).
- FR-1.2 **Visibility:** only `status = 'published'` products are visible. Draft/archived products and products whose subcategory is **inactive** never appear (FR-6.8, R13).
- FR-1.3 **Search:** one text field matching **title, tagline or description** — case-insensitive substring, trimmed, empty means no filter, input capped at 100 characters, `%`/`_` escaped. Implemented server-side with `ilike`; no full-text search in v1 (catalog is small — revisit above ~500 products).
- FR-1.4 **Subcategory filter:** a select/chip list built from that root's **active** subcategories, ordered by `sort_order`. Inactive subcategories are never offered.
- FR-1.5 **Price filter:** minimum and maximum in USD, inclusive. Empty = unbounded; non-numeric values are ignored. If `min > max`, the listing renders the "no products match" empty state (no error page).
- FR-1.6 **Sorting:** `newest` (default), `price-asc`, `price-desc`. `products.sort_order` is only a tiebreaker, then `created_at desc`, then `id` — a stable order for every sort.
- FR-1.7 **Combinable:** search, subcategory and price filters apply together (AND) with the chosen sort. All state lives in the URL (`?q=&subcategory=&min=&max=&sort=`) so filtered views are shareable, back/forward works, and no client-side fetching is required.
- FR-1.8 **Forgiving input:** an unknown or inactive `subcategory` slug is ignored (filter not applied) instead of 404ing; an unknown `sort` value falls back to `newest`.
- FR-1.9 Listings read from a single **`products_public`** view (product + subcategory + root category in one query) — no per-card queries (Appendix A §8c).
- FR-1.10 No pagination in v1 (catalog expected < 100 published products); pagination becomes a requirement before launch if that is exceeded.
- FR-1.11 The seed catalog (§10) is inserted on first setup so pages are never empty.

### FR-2: Featured Offer (Home section)

- FR-2.1 Home shows **one featured deal** when published: title, description (what's included), cover image, **original price struck through** next to the sale price (USD), Buy Now.
- FR-2.2 Modelled as a normal product with `is_featured_offer = true` plus `compare_at_price_usd`. A **partial unique index** (`where is_featured_offer and status = 'published'`) allows only one published featured offer; publishing a new one unpublishes the previous one **in the same transaction**.
- FR-2.3 A bundle offer is delivered as one file (e.g., a ZIP); the included items are also listed in the description. The offer still belongs to a real subcategory (one product = one primary subcategory).
- FR-2.4 **Empty state:** if no featured offer is published — or its subcategory is inactive — Home shows "A new offer is coming soon" with links to both listings; never an empty or broken section.
- FR-2.5 There is **no `/offer` page and no Offer nav item**; `/offer` 301-redirects to `/` (§3). Compare-at price stays visible on the product detail page and in the Home section.
- FR-2.6 The featured offer product also appears in its own root listing (it is a normal product there) but is excluded from Home's newest-products grid so it is never shown twice on the homepage.

### FR-3: Product detail page

- FR-3.1 Cover image, title, sanitized markdown description, price (and compare-at price if set), **main category and subcategory** (both displayed), **Buy Now**.
- FR-3.2 Per-product metadata + Open Graph tags (§3).
- FR-3.3 Buy Now → `/checkout/[slug]`.
- FR-3.4 Returns **404** when the product is not `published` or its subcategory is inactive — drafts/archived products are never reachable by URL.

### FR-4: Checkout page (single page, multi-section)

Checkout is a **two-stage flow** backed by a pre-created order (fixes M3):

**Stage 1 — order opened (never during render — client calls `startOrder` once after mount):**
- FR-4.1 The checkout page renders read-only; after mount, a client call hits the **`startOrder` server action** (rate-limited per IP and per session cookie), which (service role) **creates or reuses an `awaiting_payment` order** for this product — bound to the browser session via a signed cookie (or to the logged-in user if a session exists) — and returns the `order_no`. Price is read from `products` **server-side and snapshotted** — the client never sends a price or status (fixes M2). **DB writes never happen during a GET render**, so crawlers and link prefetch cannot create orders.
- FR-4.2 The page displays **`order_no` as the bank-transfer reference**: *"Include **DGA-2026-00042** in your transfer note/reference."* This is the customer's reconciliation handle and the admin's matching key.
- FR-4.3 Abandoned `awaiting_payment` orders are **purged after 48 hours** (along with any uploaded proof file).

**Section A — Your order:** product summary (image, title, price, total in USD), `order_no`.

**Section B — Payment instructions:**
- Active payment methods from admin config, rendered as selectable radio cards (logo/name).
- Selecting one reveals its instructions (account title, IBAN, bank name, reference note) with copy-to-clipboard buttons.
- **Exact-amount rule (S8):** *"Transfer exactly **$XX.00 USD** — your bank must credit the full $XX.00. Any sender-side fees are your responsibility."* The USD amount is displayed prominently everywhere an amount appears.
- Timing notice: *"Delivery within **24 hours of your order**."* (single wording — see M8/FR-7)

**Section C — Payment proof + account** (all required unless noted):

| Field | Validation |
|---|---|
| Full name | text, required |
| Email | valid email, required — verified by OTP below |
| Phone | valid international phone, required |
| Password | min 8 chars — used only if this email has no account yet |
| Transaction / reference ID | min 4 chars, required |
| Payment screenshot | `jpg/png/webp`, **max 5 MB**, direct-to-storage upload (S2), preview before submit |
| Email OTP | 6-digit code sent to the entered email (FR-4.6) |
| Turnstile CAPTCHA | invisible challenge token (FR-4.7) |
| Terms checkbox | required — links to Terms, Privacy, Refund Policy (wording: *"I agree to the Terms of Service, Privacy Policy and Refund Policy"* — no "non-refundable" phrasing) |

**Stage 2 — submit (server-side sequence):**

- FR-4.4 Verify Turnstile token + OTP code, then **conditionally update the pre-created order**: `UPDATE orders SET … WHERE id = $1 AND status = 'awaiting_payment' RETURNING *`. Zero rows affected ⇒ the order was already submitted or purged ⇒ show a friendly error (idempotency guard — the order id *is* the idempotency token; a separate `idempotency_key` column is intentionally unnecessary given M3's pre-created-order design) (fixes M6).
- FR-4.5 Account handling (fixes M7, no enumeration):
  - **Email has no account** → create account with the supplied password, start session.
  - **Email has an account** → OTP has already proven inbox ownership, so the customer is **signed in silently** (no password required, no message revealing whether the account existed).
  - Allowlisted/admin emails are **blocked at checkout** with a generic message: *"Please contact support to purchase with this email."* (defense in depth for M1.)
- FR-4.6 **Email OTP:** 6-digit code, 10-minute expiry, max 5 verification attempts, max 3 resend requests per 10 minutes (rate-limited per email + IP). Sent only after basic field validation passes. Email = **E0**.
- FR-4.7 **Turnstile** on checkout and login; rate limiting on both (per IP, e.g. 10 attempts/minute).
- FR-4.8 **Screenshot handling (S2):** uploaded **directly from the browser to Supabase Storage** via a service-role-signed upload URL at `payment-proofs/{order_id}/proof.{ext}` (no Next.js body-size limit, no Hostinger proxy limit). On submit the server: fetches the object, **sniffs magic bytes** (PNG/JPEG/WebP signatures — not just MIME/extension), enforces ≤ 5 MB, **re-encodes to strip EXIF/metadata** (sharp configured with **`limitInputPixels`, `sharp.concurrency(1)`, `cache(false)`** — decompression-bomb protection for the 1 vCPU / 1 GB host), and overwrites the object. The submitted path must match the order's prefix, else reject.
- FR-4.9 **Compensation (M6):** the proof path is deterministic (`{order_id}`), so retries overwrite rather than orphan. If the conditional update fails, any uploaded object is deleted by the catch path. Emails are **post-commit**: sent only after the DB update succeeds, and their failure **never fails the order** (logged to the order row + surfaced in admin UI).
- FR-4.10 After success: send **E1** (customer) and **E2** (admin), redirect to `/account` showing **"Pending review"**.
- FR-4.11 Logged-in customers get Section C pre-filled (email fixed, password hidden); the order attaches to their session.
- FR-4.12 One product per order (no cart). Multiple orders over time allowed. Double-submit prevented (button disable + FR-4.4 conditional update).

### FR-5: Customer account area (`/account`)

- FR-5.1 Requires login; otherwise redirect to `/login`. `noindex`.
- FR-5.2 Lists orders: product, `order_no`, date, amount (USD), status badge, payment method.
- FR-5.3 Statuses: **Awaiting payment** (abandoned checkout <48h, with "Complete payment" link), **Pending review**, **Approved**, **Rejected**.
- FR-5.4 Approved orders: **Download** button → `/api/download/[orderId]` (FR-9) — one code path with the email link.
- FR-5.5 Rejected orders: shows rejection reason + "Order again" link.
- FR-5.6 Account settings: change password (requires current password), view email, logout.

### FR-6: Admin dashboard (`/admin/*`)

- FR-6.1 **Authorization (M1):** admin access requires `app_metadata.role = 'admin'` in the verified JWT — a value **only the service-role provisioning script can set** (never writable by any client). Checks run in **middleware/proxy AND every admin server action** (S9: do not rely on middleware alone; use the current Next.js file convention for the targeted version). Unverified roles ⇒ 403. Admin accounts additionally require **MFA (TOTP)** at login. `noindex` + `X-Robots-Tag`.
- FR-6.2 **Provisioning:** `scripts/promote-admin.ts` (run locally with service role key) promotes an email listed in `ADMIN_EMAILS`; it also forces MFA enrollment on first login.
- FR-6.3 **Review queue** (`/admin`): counters (pending, approved today, total revenue) + table of orders, newest first, filterable by status and by **root category** (derived from the ordered product). **Orders pending >20 hours are highlighted red** (safeguard for the 24-hour promise, M8). Nav shows a **pending-count badge**.
- FR-6.4 **Order detail** (`/admin/orders/[id]`): customer info, `order_no`, transaction ID, payment method, **screenshot at full size** (signed URL), duplicate-transaction warning (FR-6.6), admin notes, actions:
  - **Approve** → conditional update `WHERE status='pending'` (S5); if a row is returned, mark `reviewed_by`, then send **E3**. Zero rows ⇒ "already reviewed" conflict message.
  - **Reject** → required reason modal → conditional update → send **E4**.
  - Actions only while `status = 'pending'`.
  - **Resend delivery email** button on approved orders (visible when `delivery_email_sent_at` is null or on demand).
- FR-6.5 **Product management** (`/admin/products`): admins create and edit products **without developer involvement**. The form contains exactly these fields:
  1. **Cover image** — one image, uploaded direct to Supabase Storage; saving replaces the previous cover.
  2. **Title** — required, ≤ 120 characters.
  3. **Slug** — auto-generated from the title, editable, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, **unique across products** (server check + DB unique index); a collision gets a numeric suffix rather than silently overwriting.
  4. **Short description / tagline** — required, ≤ 200 characters (used on product cards).
  5. **Full description** — markdown, rendered through the sanitizing renderer (FR-8.8).
  6. **Price (USD)** — required, `>= 0`, two decimals.
  7. **Main category** — select of the two fixed roots (Digital Assets, Ebooks).
  8. **Subcategory** — select populated **dynamically** from the chosen root (active subcategories only; the product's current subcategory is still shown if it was deactivated). Changing the root clears and repopulates the list; the server rejects a subcategory that does not belong to the selected root (FR-6.8).
  9. **Deliverable file** — one file ≤ 50 MB, direct-to-storage upload; required before publishing, optional while drafting.
  10. **Save as draft / Publish** — `draft | published | archived`.

  Plus a **"Feature as Offer"** checkbox and an optional **compare-at price** (must be greater than the price); publishing a featured offer unpublishes the previous one in the same transaction (FR-2.2). One product belongs to **one primary subcategory** in v1 — no multi-category assignment.
- FR-6.5.1 **Uploads:** cover images and product files upload **direct to Supabase Storage** via service-role-minted signed upload URLs (same pattern as FR-4.8); the Next.js server receives only the storage path, validates it and records it — **file bytes never pass through a server action**; cover images are **resized at upload time to max 1200 px wide (WebP)** using the sharp safety settings of FR-4.8.
- FR-6.5.2 **Archive instead of delete when orders exist** (fixes S4): deleting a product that has orders is blocked; archiving preserves order history and download links.
- FR-6.5.3 Orders keep their own `product_title` / `amount_usd` snapshots, so later title or price edits never rewrite history.
- FR-6.6 **Duplicate-proof control (S6):** unique partial index on `(payment_method_id, transaction_id)` for `status IN ('pending','approved')`; on conflict the submit is rejected with "This transaction ID was already used." Admin order view also warns when the transaction ID matches any other order (including rejected ones).
- FR-6.7 **Payment methods CRUD** (`/admin/payment-methods`): name, instructions, optional logo, sort order, active toggle. System banner if zero active methods (checkout is unusable).
- FR-6.8 **Category management** (`/admin/categories`) — a dedicated section linked from the admin nav. It manages the category tree **without code changes or deployments**:
  - **Fixed roots:** the two roots (Digital Assets, Ebooks) are seeded and immutable in v1 — they cannot be deleted, deactivated, renamed, re-parented or re-slugged, because the primary nav labels come from §3, not the database. Admins manage **subcategories** only.
  - **Depth:** root → subcategory, maximum depth 2, enforced by a database trigger (no third level, no subcategory promoted to a nav page).
  - **Create:** name (required, unique within its root), slug (auto from the name, editable, globally unique, `^[a-z0-9]+(?:-[a-z0-9]+)*$`), description (optional), `sort_order`, `is_active`.
  - **Edit:** name, slug, description, `sort_order`, `is_active`. Product URLs are independent of category slugs, so a slug change never breaks a product link; old filter links simply fall back to "unknown slug ignored" (FR-1.8).
  - **Order:** `sort_order` controls the order of the subcategory list in the customer filters.
  - **Activate / deactivate:** a deactivated subcategory disappears from customer filters and from the product form (for new assignments), **and its products are hidden from the storefront** (absent from listings, `/product/[slug]` → 404). The confirmation dialog states how many published products will be hidden. Deactivation never deletes or reassigns: products keep `category_id`, and reactivating restores them (R13).
  - **View products:** each subcategory links to `/admin/products?category=<id>`, listing its products and statuses.
  - **Delete:** blocked while the subcategory still has products (DB `on delete restrict` + UI guard); products must be reassigned first. Roots are never deletable.
  - **Immediate effect:** a new subcategory appears in the relevant listing filters and in the product form on the next request — no deploy and no cache purge.
  - **Validation (server action *and* database):** reject (a) a subcategory whose parent is not a root, (b) a product assigned to a root category, (c) a product whose subcategory does not belong to the selected root.

### FR-7: Email automation (Resend)

| # | Trigger | Recipient | Content |
|---|---|---|---|
| **E0** | Checkout OTP request | Customer | 6-digit verification code (10-min expiry) |
| **E1** | Order submitted | Customer | Order received: `order_no`, product, exact USD amount, *"Delivered within 24 hours of your order."* |
| **E2** | Order submitted | Admin (`ADMIN_EMAILS`) | Alert with **deep link directly to `/admin/orders/[id]`**, order no, product, amount, customer |
| **E3** | Admin approves | Customer | Payment approved + **download link** → `/api/download/[orderId]?token=…` (see FR-9), product name, support contact |
| **E4** | Admin rejects | Customer | Reason, guidance to order again or contact support |
| **E5** | Password reset (Supabase Auth) | Customer | Via **Supabase custom SMTP → Resend SMTP** with SPF/DKIM/DMARC on `digiaura.digital` — Supabase's built-in email service is test-only and **must not be used** (M5) |

- FR-7.1 **Consistent branded template** (DG AURA header, plain-text fallback, support footer). All interpolated values (name, reason, etc.) **HTML-escaped** (S7).
- FR-7.2 **Single 24-hour wording (M8):** everywhere — site, checkout notice, E1 — the promise is *"within 24 hours of your order [submission]"*. E3 has no timing claim. Admin queue highlights >20h pending orders (FR-6.3). The commitment is **manual** — there is **no automated delivery scheduler**; E3 is sent only when an admin approves, and the hourly maintenance job (Appendix A §6; plan.md M3) never initiates delivery.
- FR-7.3 Delivery failure (`delivery_email_error` set, `delivery_email_sent_at` null) is shown in admin UI with the **Resend** button (FR-6.4). Emails are post-commit and never fail an order (FR-4.9).
- FR-7.4 **Resend limits:** Free = 100 emails/day, 3,000/month (counts every message, including E5 via SMTP). One order costs **at least 4 (E0+E1+E2+E3)**, plus OTP resends and password resets ⇒ **~20 orders/day practical ceiling**. Upgrade trigger documented (R8).
- FR-7.5 Domain setup: verify `digiaura.digital` in Resend, configure SPF, DKIM, DMARC before launch; use the same domain for Supabase custom SMTP.

### FR-8: Authentication & security

- FR-8.1 Sign-up happens only at checkout; **email OTP verification replaces confirmation links** (instant but proves ownership). Password reset is the recovery path.
- FR-8.2 `/login`: email + password, Turnstile, rate-limited. `/forgot-password` → E5 → `/reset-password`.
- FR-8.3 **Supabase RLS (M2) — full policy set in Appendix A:**
  - `profiles`: user selects/updates **own row only**; rows created by a `security definer` trigger on signup.
  - `orders`: **no INSERT or UPDATE policies for clients at all** — all writes go through the service role on the server. Clients get `SELECT` on their own rows only.
  - `products`: public `SELECT` of `published` rows whose **subcategory is active**; writes service-role only.
  - `categories`: public `SELECT` of all rows (storefront metadata: names, slugs, ordering — needed to render filters and to join product categories); writes service-role only. Inactive rows are filtered by the query layer, not hidden by RLS, so product→category joins never lose their category.
  - `payment_methods`: public `SELECT` of `active` rows only; writes service-role only.
- FR-8.4 **Storage buckets (all declared, Appendix A):**

  | Bucket | Access | Contents |
  |---|---|---|
  | `payment-proofs` | **private** — no client policies; service-role signed URLs only | Order screenshots |
  | `products` | **private** — service-role signed URLs only (issued by `/api/download`) | Deliverable files |
  | `product-images` | **public read** | Cover images |
  | `payment-logos` | **public read** | Payment method logos |

  Client uploads happen only via **signed upload URLs** minted by the service role for a specific path — order proofs (FR-4.8) and admin product files / cover images (FR-6.5).
- FR-8.5 Server-side validation on every mutation; secrets server-only; security headers; no service-role key in the client bundle.
- FR-8.6 **Admin identity is never derived from a client-controllable value:** email allowlist is not an authz input; `app_metadata.role` is immutable from the client; MFA required (M1).
- FR-8.7 Rate limiting: checkout (per IP + per email), login (per IP), OTP request (per email + IP), Turnstile on checkout/login.
- FR-8.8 Markdown rendered through a sanitizing renderer; all email interpolations escaped (S7).

### FR-9: File delivery & downloads (S1)

- FR-9.1 The single download code path is **`GET /api/download/[orderId]`**:
  1. Authorize: session user owns the order **and** status = `approved`, **or** a valid `download_token` is supplied (raw token in E3 link, stored **hashed** on the order — revocable by clearing it).
  2. Issue a **60-second** signed URL from the `products` bucket and redirect (302).
  3. Record `last_downloaded_at` and increment `download_count`.
- FR-9.2 E3's link and the `/account` Download button both hit this route — one path to audit, revoke, and rate-limit.
- FR-9.3 Revocation: admin can clear `download_token` (link dies) and/or reject→reopen flows; token is single-purpose and bound to the order.
- FR-9.4 Token compared with a constant-time hash lookup; never logged in full.
- FR-9.5 The route **only issues the 302 redirect to the signed URL — it never streams file bytes through the Node process**, keeping downloads clear of Hostinger's 120-second request timeout and memory limits.

---

## 5. Data Model

```sql
-- ── Enums (text + CHECK, shown as constraints) ─────────────────────────────
-- products.status : 'draft' | 'published' | 'archived'          (S4)
-- orders.status   : 'awaiting_payment' | 'pending' | 'approved' | 'rejected'

create sequence order_no_seq;   -- S4: no app-level counter, no yearly reset;
                                -- year prefix reflects creation date

create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  phone       text,
  created_at  timestamptz default now()
);

-- ── Categories: two fixed roots + admin-managed subcategories (max depth 2) ──
create table categories (
  id           uuid primary key default gen_random_uuid(),
  parent_id    uuid references categories(id) on delete restrict,   -- null = root
  name         text not null,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description  text,
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now(),
  constraint categories_not_own_parent check (parent_id is null or parent_id <> id),
  constraint categories_roots_stay_active check (parent_id is not null or is_active)
);
create unique index categories_parent_name_uniq on categories (parent_id, name)
  where parent_id is not null;
create index categories_parent_sort_idx on categories (parent_id, sort_order);
-- Seeded roots (FR-6.8, immutable in v1): Digital Assets (digital-assets) · Ebooks (ebooks).
-- Trigger categories_guard() blocks: depth > 2, deleting a root, editing a root's name/slug/parent_id.

create table products (
  id                  uuid primary key default gen_random_uuid(),
  category_id         uuid not null references categories(id) on delete restrict,  -- MUST be a subcategory (FR-6.8)
  title               text not null,
  slug                text not null unique,
  tagline             text,
  description         text,                     -- markdown, rendered sanitized (S7)
  price_usd           numeric(10,2) not null check (price_usd >= 0),
  compare_at_price_usd numeric(10,2)
                      check (compare_at_price_usd is null or compare_at_price_usd > price_usd),
  is_featured_offer   boolean not null default false,   -- FR-2.2 (replaces category = 'offer')
  cover_image_path    text,                     -- bucket: product-images (public)
  file_path           text,                     -- bucket: products (private)
  file_name           text,
  file_size_bytes     bigint check (file_size_bytes <= 52428800),  -- 50 MB cap (M4)
  status              text not null default 'draft'
                      check (status in ('draft','published','archived')),
  sort_order          int not null default 0,   -- tiebreaker only; default sort is newest first (FR-1.6)
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);
create index products_listing_idx on products (category_id, status, created_at desc, id);
create index products_status_created_idx on products (status, created_at desc) where status = 'published';
create unique index products_one_featured_offer on products (is_featured_offer)
  where is_featured_offer and status = 'published';                -- FR-2.2: at most one featured offer
-- Trigger products_category_guard() rejects a category_id pointing at a root (parent_id is null):
-- every product belongs to a subcategory. Server validation mirrors it (FR-6.8).

create table payment_methods (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  instructions  text not null,
  logo_path     text,                         -- bucket: payment-logos (public)
  sort_order    int not null default 0,
  active        boolean not null default true,
  created_at    timestamptz default now()
);

create table orders (
  id                     uuid primary key default gen_random_uuid(),
  order_no               text not null unique
                         default 'DGA-' || to_char(now(),'YYYY') || '-'
                                || lpad(nextval('order_no_seq')::text, 5, '0'),
  user_id                uuid references profiles(id),   -- null while awaiting_payment (guest checkout open); set at submit
  product_id             uuid not null references products(id),
  product_title          text not null,        -- S4 snapshot
  payment_method_id      uuid references payment_methods(id),
  payment_method_name    text,                 -- S4 snapshot
  amount_usd             numeric(10,2) not null,   -- snapshotted server-side (M2)
  full_name              text,                 -- required once submitted
  email                  text,                 -- snapshot; required once submitted
  phone                  text,                 -- required once submitted
  transaction_id         text,
  screenshot_path        text,                 -- bucket: payment-proofs (private)
  status                 text not null default 'awaiting_payment'
                         check (status in ('awaiting_payment','pending','approved','rejected')),
  rejection_reason       text,
  admin_notes            text,
  reviewed_by            text,                 -- S4 audit trail (admin user id/email)
  reviewed_at            timestamptz,
  download_token_hash    text,                 -- S1: hashed per-order token (E3 link)
  delivery_email_sent_at timestamptz,
  delivery_email_error   text,
  delivery_email_attempts int not null default 0 check (delivery_email_attempts >= 0),  -- E3/E4 retry counter (0006)
  last_downloaded_at     timestamptz,          -- S1 audit
  download_count         int not null default 0,
  created_at             timestamptz default now(),
  updated_at             timestamptz default now(),
  -- 0006: a submitted order must carry its customer + account (FR-4.4/FR-4.5)
  constraint orders_submitted_required check (
    status = 'awaiting_payment'
    or (user_id is not null and full_name is not null and email is not null and phone is not null)
  )
);
create index orders_user_idx        on orders (user_id);
create index orders_status_created_idx on orders (status, created_at);   -- queue + >20h highlight
create unique index orders_one_txn  on orders (payment_method_id, transaction_id)
  where status in ('pending','approved') and transaction_id is not null; -- S6
```

**Supporting objects (Appendix A has full SQL):**
- Trigger `handle_new_user()` → creates the `profiles` row on signup (S4).
- Trigger `categories_guard()` → max depth 2 (root → subcategory) and immutable roots (FR-6.8).
- Trigger `products_category_guard()` → `products.category_id` must be a subcategory, never a root.
- View **`products_public`** → published products in active subcategories with subcategory + root category in one row; the single query source for listings and product detail (FR-1.9, FR-3.4).
- RLS enabled on **all five tables** (profiles, categories, products, payment_methods, orders) with the policies of FR-8.3.
- Storage policies for the four buckets of FR-8.4.
- Seed: the two roots + the initial subcategories (§10), all active (`is_active = true`).

**Design notes:**
- `awaiting_payment` orders are created at checkout open (M3) and purged after 48h.
- Price is snapshotted twice: at order creation (server-side read) — the client can never influence it (M2).
- `order_no` uniqueness comes from a Postgres sequence (no app-code races, S4); the year segment is cosmetic (no yearly reset).
- **Idempotency (M6):** the pre-created order id is the idempotency token; `WHERE status='awaiting_payment'` makes submission exactly-once. No separate `idempotency_key` column (documented deviation — redundant under M3's design).
- **Errata — plan-level additions (v1.2):** `plan.md`/`task.md` extend this schema with the **`otp_codes`** table (custom HMAC-keyed OTP, no client RLS policies), the **`rate_limits`** table (DB-backed counters for OTP/login), **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types`** on `payment-proofs`, a **global daily OTP send cap**, **`download_token_hash` expiry (90 days) + 50-download cap**, and **hourly retry (≤3) of failed E3/E4** sends. These hardening items are additive and do not change any approved requirement; full detail in plan.md §3–4.
- **Checkout errata (v1.6, migration `0006`):** pre-created `awaiting_payment` orders are inserted with only `product_id`, `product_title`, `amount_usd` and optionally `user_id`, so `user_id`/`full_name`/`email`/`phone` are nullable until submission (constraint `orders_submitted_required`); `delivery_email_attempts` counts E3/E4 retry attempts (cron stops at 3 and leaves `delivery_email_error` flagged); helper RPCs `admin_email_blocked(text)`, `auth_user_id_by_email(text)` and `otp_claim_attempt(uuid, text)` are `security definer` and executable by `service_role` only.
- **Catalog model (v1.5):** `categories` is self-referencing with a hard **depth limit of 2** — the two roots are seeded and immutable, subcategories are admin data. A product stores exactly **one** `category_id`, always pointing at a subcategory; the root category is derived through `parent_id` (no duplicated root column, so the two can never disagree). Category slugs are globally unique; names are unique within a root.
- **Offer model (v1.5):** the featured deal is a normal product with `is_featured_offer = true` and a compare-at price; the partial unique index keeps at most one published featured offer. It uses the same checkout, order and download paths as every other product — no parallel offer entity, no second payment flow.
- **Visibility (v1.5):** a product is customer-visible only when `status = 'published'` **and** its subcategory `is_active`. Enforced in RLS (products policy) and in the `products_public` view, so listings, detail pages and the Home sections cannot disagree.
- **Ordering (v1.5):** listings default to newest first; `products.sort_order` survives only as a tiebreaker and for compatibility — admin ordering of **categories** is what drives filter order (`categories.sort_order`).

### 5.1 Migration from the v1.4 catalog (backfill — no data loss)

Required for any environment that already holds v1.4 products. Runs as **one transaction**, before the old column is dropped:

1. **Create `categories`** and seed the two roots plus the subcategories of §10 (idempotent `on conflict do nothing`).
2. **Add** `products.category_id` (nullable) and `products.is_featured_offer` (default `false`).
3. **Backfill `category_id`** from the legacy `category` enum:

   | Legacy `category` | New subcategory | Root |
   |---|---|---|
   | `workflow` | `ai-workflows` | Digital Assets |
   | `course` | `courses` | Digital Assets |
   | `ebook` | `other-ebooks` | Ebooks |
   | `offer` | `other-digital-resources` | Digital Assets |

   Any row that cannot be mapped **aborts the migration** (`raise exception`) — no silent default bucket.
4. **Backfill `is_featured_offer`:** `true` only for the legacy row with `category = 'offer' and status = 'published'` (the old partial index guaranteed at most one, so the new unique index cannot conflict). Unpublished legacy offer rows become ordinary products in `other-digital-resources` for the admin to re-categorise.
5. **Enforce** `category_id not null`.
6. **Drop** the legacy pieces: the `products.category` CHECK constraint, the two old indexes (`products_listing_idx`, `products_one_published_offer`) and then the `category` column itself.
7. **Create** the v1.5 indexes/constraints, the two triggers and the `products_public` view (Appendix A §8).

**Nothing is deleted or rewritten:** `orders.product_id`, `orders.product_title` and `orders.amount_usd` are untouched (orders never referenced `products.category`), so purchase history, download tokens and delivery records survive intact. The mapping is reversible by re-deriving the enum from the four subcategory slugs if a rollback is ever needed.

> **Current environment:** no migrations are applied on the Supabase project yet, so this backfill is expected to be a **no-op** today. It is specified anyway because the M1 migrations must create the final schema from the start and any later environment must migrate safely.

---

## 6. Key User Flows

### 6.1 Purchase flow (happy path)

```
Browse Home → /digital-assets | /ebooks (search, subcategory, price filters, sort)
  → Product detail (/product/[slug])        [or Home featured offer → product detail]
  → Buy Now → /checkout/[slug]
      ├─ (server) create/reuse awaiting_payment order → show order_no
      ├─ choose payment method → read IBAN instructions → copy IBAN + order_no
      └─ transfer exact USD amount (bank note = order_no)
  → Fill form: name, email, phone, password?, transaction ID, screenshot (direct upload)
  → Request OTP → enter 6-digit code (E0)
  → Submit (Turnstile verified)
      ├─ conditional UPDATE awaiting_payment → pending   (exactly-once, M6)
      ├─ account created (new email) or silent sign-in (existing, OTP-proven)
      ├─ E1 → customer   E2 → admin (deep link to order)
  → Redirect /account → "Pending review"
  → (within 24h of submission) admin opens /admin/orders/[id] → Approve
      ├─ conditional UPDATE pending → approved (race-safe, S5)
      └─ E3 → customer with /api/download/[orderId]?token=…
  → Customer clicks link (or /account Download) → 60s signed URL → file downloaded ✓
```

### 6.2 Rejection flow

```
Admin → Reject → required reason → conditional update → E4 → customer
  → /account shows reason → "Order again" → product page → new awaiting_payment order
```

### 6.3 Returning customer

```
/login (email + password + Turnstile) → /account → order statuses
  → approved → Download (fresh 60s signed URL via /api/download)
```

### 6.4 Abandoned checkout

```
Checkout opened → awaiting_payment order + uploaded proof file
  → never submitted → purged after 48h (order + file)
  → logged-in user sees "Awaiting payment · Complete payment" in /account until purged
```

### 6.5 Admin adds a subcategory (no deploy)

```
/admin/categories → New subcategory under a chosen root
  → name + slug + description + sort_order + is_active
  → save (server action + DB validate: parent is a root, depth 2, unique slug, unique name in root)
  → appears immediately in that root's listing filter and in the product form (no deploy, no cache purge)
  → admin assigns products via the product form (root → subcategory)
```

### 6.6 Admin deactivates a subcategory

```
/admin/categories → toggle is_active off
  → confirmation states how many published products will be hidden
  → subcategory disappears from customer filters and from the product form (new assignments)
  → its products leave the listings and /product/[slug] returns 404
  → products keep category_id (nothing deleted or reassigned); reactivating restores everything
```

---

## 7. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Responsive | Fully usable 360 px → 1440 px; grids collapse to one column on mobile |
| Performance | Cover images pre-resized to **max 1200 px wide, WebP** at admin upload; served with `next/image` **unoptimized** (or a plain `<img>`) — **no Next.js runtime image optimizer on this host**; lean first-load JS; Lighthouse ≥ 85 on product pages |
| Catalog queries | Listings, search and filters execute **server-side** as one indexed query against `products_public` (no per-card queries, no client-side fetching); `products` is indexed on `(category_id, status, created_at desc, id)` and `(status, created_at desc)`; expected result sets < 100 products (FR-1.10), so filtering must stay well inside the 1 vCPU / 120-second budget |
| Host resources | **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** — no file bytes streamed through Node (`/api/download` redirects only), sharp runs `concurrency(1)`, hourly work is batched and well under the 120-second timeout, and the 10 GB disk holds the application only (customer files live in Supabase Storage) |
| Accessibility | Semantic HTML, labelled fields, visible focus, alt text |
| Uploads | Direct-to-storage signed upload URLs for **all** uploads — screenshots (S2), admin product files (≤ 50 MB) and cover images; the Next.js server receives only storage paths; magic-byte sniffing + EXIF strip for screenshots; sharp runs with `limitInputPixels`, `concurrency(1)`, `cache(false)`; `serverActions.bodySizeLimit` stays at the default — **no file bytes transit server actions** |
| Markdown/XSS | Sanitizing renderer for descriptions; escaped interpolations in emails (S7) |
| Browsers | Latest 2 versions of Chrome, Edge, Firefox, Safari |
| Localization | English only; all amounts `$XX.00` USD with exact-USD transfer rule (S8) |
| Email resilience | Post-commit sends; failures logged on order + admin Resend button (never fail an order) |
| Logging | Server logs for checkout submissions, OTP attempts, admin actions, email sends |
| Legal | Terms/Privacy/Refund pages live before launch; wording reviewed by counsel (R10) |

---

## 8. Data Retention, Privacy & Supabase Plan

### 8.1 Supabase Free plan (M4 decision: **Free now, upgrade later**)

Hard constraints the spec enforces from day one:

- **File cap:** every product file ≤ **50 MB** (DB check + admin upload validation; instruct admins to compress). Larger deliverables are only possible after upgrading.
- **Storage budget:** 1 GB total (products + proofs + images). Estimated headroom: ~20 products at 30 MB + screenshots.
- **Egress:** 5 GB/month free — repeated downloads of the same ZIP consume it fast.

**Upgrade triggers (documented, not aspirational):** storage > 700 MB · egress > 4 GB/month · need any file > 50 MB · approaching 20 orders/day (also Resend, R8).

**Free-plan risks to verify at implementation (against current Supabase docs):**
- **Project pausing after inactivity** — production traffic normally keeps a project active; verify the inactivity definition. Mitigation if it applies: scheduled lightweight keep-alive query.
- **No daily backups on Free** — mitigation: weekly `pg_dump` export + admin keeps local copies of all product files (source of truth outside Supabase).

### 8.2 Payment screenshot retention

- Screenshots contain bank details ⇒ **retention: 12 months from order date**, then deleted (order row keeps `screenshot_path` null'd, status/audit preserved). Purge = monthly script (documented in ops).
- **Deletion requests:** customers email support; verified requests fulfilled within 30 days (profile, orders, screenshots). Documented in the Privacy Policy.

---

## 9. Assumptions & Out of Scope

### Assumptions

1. **Home is an independent page** at `/` (HTTP 200) — it never renders a listing page. Primary navigation is exactly **five** items: Home · Digital Assets · Ebooks · About · Contact.
2. **No cart** — one product per order.
3. **Catalog is data-driven:** the two root categories (Digital Assets, Ebooks) are fixed and seeded; every subcategory is admin-managed data (FR-6.8) that reaches the storefront filters and the product form **without a code change or deployment**.
4. **One product = one primary subcategory.** Maximum category depth is 2 (root → subcategory); subcategories never become primary navigation items and never get their own route in v1.
5. The 24-hour clock is a **manual team process commitment from submission** — there is **no automated delivery scheduler**; E3 is sent when an admin approves. The app supports the promise with the >20h admin highlight. Hourly **maintenance** work only — abandoned-order cleanup, orphan uploads, failed E3/E4 retries — runs via `/api/cron/hourly`, triggered by a scheduled GitHub Actions workflow; it never initiates a first delivery.
6. Supabase **Free** at launch with the caps/risks of §8; Resend **Free** (~20 orders/day).
7. Domain is **`digiaura.digital`** *(confirmed)*; Resend domain verification + SPF/DKIM/DMARC done before launch.
8. Hostinger **managed Node.js hosting builds and serves the app itself** (GitHub deploy primary: Hostinger installs dependencies, runs the build script, and starts the Next.js standalone server; a CI-built `.zip` is a fallback only if Hostinger accepts prebuilt output — verify in T0.3). **Node 22 LTS** (`engines`) and **Next.js 16.x** (`output: "standalone"` in `next.config.ts`) are pinned; if the Turbopack build fails on Hostinger, the documented fallback is `next build --webpack`. The exact **startup command and deployment directory** are documented in T0.3 and verified on the real application at first deployment (M8; T0.9 waived). Runtime constraints: **one long-running Node process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers**. Current plan resources: **1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, 100 GB/month bandwidth, Singapore** (PHP workers 20 — not applicable to Node.js); see R1.
9. Customer support is handled by email (support address in all templates and footer).
10. Admin provisioning is a manual script run by the team (no self-serve admin registration).
11. **At most one published featured offer** at a time (`products.is_featured_offer` + partial unique index). The offer is a normal product with a compare-at price — not a separate category, table or payment flow.
12. One deliverable file per product (bundles = one ZIP, ≤ 50 MB).

### Out of scope (v1)

- Online card/crypto gateways, cart, coupons, subscriptions
- **Multi-category products** (one product in several subcategories), **category landing pages / per-subcategory routes**, and category depth beyond 2 (root → subcategory)
- **Offer scheduling** (start/end dates), offer-specific coupons, countdown timers
- **Course/LMS features:** video hosting or streaming, lessons, progress tracking, certificates
- **Contact form / ticketing** — `/contact` is an informational page in v1
- **Catalog pagination** until the 100-product trigger of FR-1.10; full-text search / typo tolerance (search is `ilike` substring matching in v1)
- Refund processing automation, multi-currency, multi-language, tax/VAT
- Reviews, wishlist, affiliates, blog, mobile apps, push notifications
- Automated 24-hour **delivery** scheduler/cron (delivery is approval-triggered; the hourly maintenance job only cleans up and retries — it never sends a first delivery)
- Self-serve admin MFA recovery flows (manual support recovery)

---

## 10. Seed Catalog (initial content)

**Root categories (seeded, immutable in v1):** `Digital Assets` (`digital-assets`) · `Ebooks` (`ebooks`).

**Subcategories seeded under Digital Assets** — admin-managed from day one; this list is initial data, **not** a hardcoded enum:

`design-assets` · `mockups` · `psds` · `pngs` · `templates` · `icons` · `fonts` · `textures` · `text-effects` · `plugins` · `ai-tools` · `ai-workflows` · `tutorials-guides` · `courses` · `other-digital-resources`

**Subcategories seeded under Ebooks:**

`ai-technology` · `graphic-design` · `business-entrepreneurship` · `digital-marketing` · `youtube-content-creation` · `personal-development-habits` · `other-ebooks`

All seeded subcategories are `is_active = true` with `sort_order` following the order above.

| Root | Subcategory | Seed items | Suggested price |
|---|---|---|---|
| Digital Assets | AI Workflows | 2 AI automations (e.g. "Lead Follow-up Automation", "Content Repurposing Workflow") | $29 – $49 |
| Digital Assets | Courses | 1 course | $99 – $149 |
| Ebooks | Other Educational Ebooks | 1–2 e-books | $12 – $19 |
| Digital Assets | Other Digital Resources | 1 bundle (course + e-book) marked **`is_featured_offer = true`**, compare-at $149 → sale $79 | $79 |

Seed files are placeholder PDFs ≤ 50 MB; the admin replaces them with real deliverables before launch. Seeded subcategories without products simply render the empty state. Home shows the featured offer plus the newest 8 published products (FR-2.1).

---

## 11. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Hostinger managed Node.js limits: **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** (PHP workers 20 — not used by Node.js), **one long-running Node process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers**, Turbopack build failures | **Primary: Hostinger GitHub deploy** — Hostinger installs deps, runs the build, starts the standalone server (Node **22 LTS** + Next **16.x** pinned, `output: "standalone"`; `next build --webpack` fallback if Turbopack fails). **Fallback: Linux-CI standalone `.zip`** only if Hostinger accepts prebuilt output (verify T0.3). Resources protected by design: direct-to-storage uploads (no file bytes through Node), redirect-only downloads, sharp `concurrency(1)`, bounded cron batches well under 120 s. The 10 GB disk hosts the app (build + runtime), not customer files (Supabase Storage, §8). Scheduled work runs **outside** the site via GitHub Actions — no background workers. All limits checked with real load at first deployment/M8 before launch (T0.9 waived); **VPS is the final fallback** if the plan cannot sustain traffic |
| R2 | Manual-transfer fraud / fake screenshot | Manual approval always; stored screenshot + txn ID; **duplicate-transaction uniqueness + admin warning (S6)**; never auto-approve |
| R3 | Email delivery failure | Post-commit sends, `delivery_email_error` on order, admin Resend button, E2 keeps team informed |
| R4 | Download link shared publicly | Hashed, revocable per-order token; 60-second signed URL redirect; `download_count` audit |
| R5 | Supabase Free caps (50 MB/file, 1 GB, egress, pausing, no backups) | §8 caps enforced in schema; upgrade triggers; weekly pg_dump + local file archive |
| R6 | Weak customer passwords | Min 8 chars; Supabase auth rate limits; Turnstile |
| R7 | Checkout abuse / enumeration / pre-registration | **Email OTP ownership proof (M7)**, silent sign-in for existing accounts, Turnstile, rate limits, admin-email checkout block |
| R8 | Resend Free limits (100/day) | ~20 orders/day ceiling (≥4 emails/order + resends/resets); 70–80 % alert → upgrade path documented (FR-7.4) |
| R9 | Hostinger proxy body-size limits | Direct-to-storage uploads bypass the proxy (S2) |
| R10 | Legal wording unreviewed | Draft Terms/Privacy/Refund pages shipped; **counsel review required before launch** |
| R11 | **Catalog migration** (v1.4 enum → `categories`): mis-mapped products, orphaned rows, or a column dropped while something still reads it | Single-transaction migration (§5.1) with an explicit mapping table and `raise exception` on unmapped rows; `category_id` added nullable → backfilled → `not null`; legacy constraints/indexes dropped only after verification; order snapshots and download tokens untouched; rehearsed on the staging Supabase project (no migrations are applied in production yet) |
| R12 | **Filter/search cost** on 1 vCPU / 1 GB RAM — arbitrary `q`, price and sort combinations could scan `products` on every request | Indexed queries on `(category_id, status, created_at)` and `(status, created_at)`; one `products_public` query per page (no N+1); `ilike` over a catalog expected < 100 rows; input length caps; pagination deferred only until the 100-product trigger (FR-1.10); timings observed at first deployment/M8 and the M7 smoke test |
| R13 | **Category deactivation hides products** — an admin switches a subcategory off and its published products vanish from the storefront | Confirmation dialog states how many published products will be hidden; products keep `category_id` (nothing deleted or reassigned); reactivation restores them immediately; behaviour documented in the ops runbook and the admin UI |

---

## 12. Acceptance Criteria (v1 sign-off)

1. **Navigation:** exactly **five** primary pages, in the fixed order Home · Digital Assets · Ebooks · About · Contact — no Offer, Workflow, Course or per-subcategory item. The desktop header shows the logo (→ Home) plus the four section links, the search box and My account (§3).
2. **Home:** `/` returns 200 and renders the brand introduction, the featured offer (when published), the newest published products (excluding the offer) and the Home sections listed in §3; it does **not** render a listing page.
3. **Digital Assets listing:** `/digital-assets` shows only published products whose root category is Digital Assets; Ebooks products, drafts and archived products never appear.
4. **Ebooks listing:** `/ebooks` shows only published Ebooks products.
5. **Search / filter / sort:** search matches title, tagline and description; the subcategory filter, the min/max price filter and `newest` / `price-asc` / `price-desc` sorting each return the expected, correctly ordered result set from real database data.
6. **Combined filters:** search + subcategory + price + sort applied together return the intersection; the state lives in the URL and survives reload and back/forward navigation.
7. **Product cards:** every card shows one cover image, the title, the short tagline and the USD price (compare-at price struck through when set).
8. **Card → detail:** clicking a card opens `/product/[slug]` for that product, for both roots.
9. **Buy Now:** the detail page's Buy Now opens `/checkout/[slug]` and the existing pre-created-order checkout still runs.
10. **Admin products:** an admin can create and edit a product with cover image, title, auto-generated unique slug, tagline, full description, USD price, main category, subcategory, deliverable file, and save as draft or publish; a duplicate slug is rejected or resolved with a suffix.
11. **Admin categories:** an admin can create, edit, reorder and activate/deactivate a subcategory **without a code change or deployment**, and it appears in the relevant customer filter and in the product form on the next request.
12. **Dependent subcategories:** the product form's subcategory options change with the selected main category, and the server rejects a subcategory that does not belong to it.
13. **Inactive categories:** a deactivated subcategory disappears from customer filters; its products leave the listings and `/product/[slug]` returns 404; reactivating restores them; products never lose their `category_id`.
14. **Migration integrity:** after the backfill every product has a `category_id` pointing at a subcategory; product count, orders, `product_title` / `amount_usd` snapshots and download tokens are unchanged; the legacy `category` column, its CHECK constraint and its two indexes are gone.
15. **Courses:** Courses appear under Digital Assets (listing and filter) and are still delivered as a single downloadable file — no LMS behaviour.
16. **Featured offer:** the single published featured offer appears on Home with its compare-at price and no Offer nav item; publishing a second one unpublishes the first in the same transaction; `/offer` 301-redirects to `/`; the empty state appears when none is published.
17. **Existing flows unaffected:**
    - (a) **Checkout:** the pre-created `awaiting_payment` order displays `order_no` as the bank reference; OTP required; Turnstile active; exact-USD notice visible; a 6 MB screenshot is **rejected** and a 5 MB screenshot is accepted after the magic-byte check.
    - (b) **M1 test:** an account registered with an admin email **cannot** reach `/admin` (no role in `app_metadata`) and is blocked at checkout; a non-allowlisted user with a forged/absent role gets 403 in middleware **and** in server actions; admin login enforces MFA.
    - (c) **M2 test:** a customer JWT calling Supabase REST **cannot** insert an order or update `status`/`amount_usd` of any order (403); the anon key cannot read `payment-proofs`/`products` objects.
    - (d) **Double-submit test:** two rapid submits of the same checkout produce exactly one `pending` order.
    - (e) **Resend-failure test:** the order still becomes `pending` when Resend errors; the error is visible in the admin UI and the Resend button succeeds on retry.
    - (f) **Review test:** admin (role + MFA) can view the screenshot, approve → E3 with a **working** download link, reject → E4 with reason; two simultaneous reviews resolve to exactly one outcome.
    - (g) **Duplicate txn test:** reusing a `(payment_method_id, transaction_id)` on a pending/approved order is blocked and warned in admin.
    - (h) `/account` shows correct statuses (including awaiting-payment with 48h purge); Download works; password change works.
18. **Legacy routes:** `/workflow` → `/digital-assets`, `/ebook` → `/ebooks`, `/course` → `/digital-assets?subcategory=courses`, `/offer` → `/` — all **301**, none 404.
19. **Responsive + host limits:** the storefront (including listings with filters applied) is usable from 360 px to 1440 px and stays inside the Hostinger limits of R1 — single Node process, RAM under 1 GB under normal load, redirect-only downloads, no background workers.
20. **Email:** E0–E5 verified end-to-end with the `digiaura.digital` domain (SPF/DKIM/DMARC pass); Supabase password reset arrives via custom SMTP.
21. **SEO + deployment:** sitemap includes the five pages and published products; robots/noindex correct; legal pages live; English/USD throughout; deployed on Hostinger with Supabase Cloud, custom domain and HTTPS — and the **deployment checks pass on the real host at first deploy / M8 (originally T0.9; spike waived)**: production build, application startup, standalone deployment (documented startup command + deployment directory), RAM under 1 GB, simultaneous customer/admin requests, a complete 5 MB screenshot upload, no unexpected Node.js restarts, and observed 40-process-limit behaviour.

---

## Appendix A — RLS, Storage & Supporting SQL

```sql
-- ═══════════════════════════════════════════════════════════════════
-- 1. Profiles auto-created on signup (S4)
-- ═══════════════════════════════════════════════════════════════════
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ═══════════════════════════════════════════════════════════════════
-- 2. Table RLS (M2: orders are service-role write-only for clients)
-- ═══════════════════════════════════════════════════════════════════
alter table profiles      enable row level security;
alter table products      enable row level security;
alter table categories    enable row level security;
alter table payment_methods enable row level security;
alter table orders        enable row level security;

-- profiles: own row only
create policy profiles_select_own on profiles
  for select using (auth.uid() = id);
create policy profiles_update_own on profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);
-- (no insert/delete policies — trigger/service role only)

-- orders: SELECT own rows ONLY. No INSERT/UPDATE/DELETE policies:
-- all writes happen with the service role, which bypasses RLS.
create policy orders_select_own on orders
  for select using (auth.uid() = user_id);

-- products: public read of published rows in ACTIVE subcategories only (v1.5)
create policy products_public_read on products
  for select using (
    status = 'published'
    and exists (
      select 1 from categories c
       where c.id = products.category_id and c.is_active
    )
  );
-- (no write policies — service role only)

-- categories: public read of the whole tree (storefront metadata used for filters and
-- for joining a product to its root/subcategory). Inactive rows are filtered by the
-- query layer, not hidden here, so product joins never lose their category (FR-6.8).
create policy categories_public_read on categories
  for select using (true);
-- (no write policies — service role only)

-- payment_methods: public read of active rows only
create policy payment_methods_public_read on payment_methods
  for select using (active = true);
-- (no write policies — service role only)

-- ═══════════════════════════════════════════════════════════════════
-- 3. Storage buckets & policies (FR-8.4)
-- ═══════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public) values
  ('payment-proofs',  'payment-proofs',  false),
  ('products',        'products',        false),
  ('product-images',  'product-images',  true),
  ('payment-logos',   'payment-logos',   true)
on conflict (id) do nothing;

alter table storage.objects enable row level security;

-- Private buckets: NO client policies exist → anon/authenticated
-- clients get 400/401. All access via service-role signed URLs
-- (uploads: signed upload URLs minted per order, FR-4.8;
--  downloads: /api/download issues 60s signed URLs, FR-9).

-- Public buckets: read for everyone
create policy product_images_public_read on storage.objects
  for select using (bucket_id = 'product-images');
create policy payment_logos_public_read on storage.objects
  for select using (bucket_id = 'payment-logos');
-- No insert/update/delete policies for clients on ANY bucket.

-- ═══════════════════════════════════════════════════════════════════
-- 4. Race-safe review (S5) — run in a transaction / server action
-- ═══════════════════════════════════════════════════════════════════
-- APPROVE (service role):
--   update orders
--      set status = 'approved', reviewed_at = now(), reviewed_by = $admin,
--          updated_at = now()
--    where id = $id and status = 'pending'
--  returning *;
--   → 1 row: send E3 (post-commit). 0 rows: "already reviewed" conflict.
--
-- REJECT: same pattern with status='rejected', rejection_reason=$reason → E4.

-- ═══════════════════════════════════════════════════════════════════
-- 5. Checkout submission (M2 + M6) — service role only
-- ═══════════════════════════════════════════════════════════════════
--   update orders
--      set status = 'pending',
--          user_id = $user_id,                  -- claims a guest order (user_id null) at submit (0006)
--          payment_method_id = $pm, payment_method_name = $pm_name,
--          transaction_id = $txn, screenshot_path = $path,
--          full_name = $name, email = $email, phone = $phone, updated_at = now()
--    where id = $order_id
--      and status = 'awaiting_payment'          -- exactly-once guard
--      and (user_id is null or user_id = $user_id)
--  returning *;
--   → 0 rows: already submitted or purged → friendly error, no writes.
--   Price (amount_usd) and product_title are NEVER updated here (M2).

-- ═══════════════════════════════════════════════════════════════════
-- 6. Purge job — run hourly via /api/cron/hourly (GitHub Actions scheduled workflow primary — with CRON_SECRET header, bounded batches, idempotent, well under 120 s; Hostinger cron optional if verified — plan.md M3/M8)
-- ═══════════════════════════════════════════════════════════════════
--   delete from orders
--    where status = 'awaiting_payment'
--      and created_at < now() - interval '48 hours'
--   returning screenshot_path, id;
--   → for each returned path: storage.remove([path]) (service role)

-- ═══════════════════════════════════════════════════════════════════
-- 7. Admin provisioning (M1) — local script, service role only
-- ═══════════════════════════════════════════════════════════════════
--   if (!ADMIN_EMAILS.includes(email)) throw 'not allowlisted'
--   admin.auth.admin.updateUserById(userId, {
--     app_metadata: { role: 'admin' }      // client cannot write this
--   })
--   Authorization everywhere:
--     const role = (await supabase.auth.getUser()).data.user?.app_metadata?.role
--     if (role !== 'admin') → 403     // in proxy/middleware AND server actions
--   + MFA (TOTP) enrollment enforced at first admin login.

-- ═══════════════════════════════════════════════════════════════════
-- 8. Categories (v1.5): guards, public view, migration order
-- ═══════════════════════════════════════════════════════════════════

-- 8a. Depth limit (root → subcategory) + immutable roots
create or replace function public.categories_guard()
returns trigger
language plpgsql
as $$
declare
  parent_parent uuid;
begin
  if tg_op = 'DELETE' then
    if old.parent_id is null then
      raise exception 'root categories cannot be deleted';
    end if;
    return old;
  end if;

  if new.parent_id is null then
    if tg_op = 'UPDATE' then
      if old.parent_id is not null then
        raise exception 'a subcategory cannot be promoted to a root';
      end if;
      if new.name <> old.name or new.slug <> old.slug then
        raise exception 'root categories are fixed in v1 (name and slug are not editable)';
      end if;
    end if;
    return new;
  end if;

  select c.parent_id into parent_parent
    from public.categories c where c.id = new.parent_id;
  if not found then
    raise exception 'parent category % does not exist', new.parent_id;
  end if;
  if parent_parent is not null then
    raise exception 'maximum category depth is 2 (root -> subcategory)';
  end if;

  return new;
end;
$$;

create trigger categories_guard_trg
  before insert or update or delete on categories
  for each row execute function public.categories_guard();

-- 8b. A product may only reference a subcategory, never a root (FR-6.8)
create or replace function public.products_category_guard()
returns trigger
language plpgsql
as $$
declare
  is_root boolean;
begin
  select (c.parent_id is null) into is_root
    from public.categories c where c.id = new.category_id;
  if not found then
    raise exception 'category % does not exist', new.category_id;
  end if;
  if is_root then
    raise exception 'products must belong to a subcategory, not a root category';
  end if;
  return new;
end;
$$;

create trigger products_category_guard_trg
  before insert or update of category_id on products
  for each row execute function public.products_category_guard();

-- 8c. Public read model — one query gives product + subcategory + root category
--     (security_invoker keeps the caller's RLS in force: published + active only)
create view public.products_public
with (security_invoker = true) as
select
  p.id, p.title, p.slug, p.tagline, p.description,
  p.price_usd, p.compare_at_price_usd, p.cover_image_path,
  p.is_featured_offer, p.status, p.created_at,
  sub.id     as subcategory_id,
  sub.name   as subcategory_name,
  sub.slug   as subcategory_slug,
  root.id    as root_category_id,
  root.name  as root_category_name,
  root.slug  as root_category_slug,
  p.sort_order -- tiebreaker for listing sorts (FR-1.6; migration 0005)
from public.products p
join public.categories sub  on sub.id  = p.category_id
join public.categories root on root.id = sub.parent_id
where p.status = 'published'
  and sub.is_active;

grant select on public.products_public to anon, authenticated;

-- 8d. Migration order (§5.1) — one transaction, before the legacy column is dropped:
--   1. create table categories; seed the two roots + §10 subcategories
--   2. alter table products add column category_id uuid references categories(id) on delete restrict;
--      alter table products add column is_featured_offer boolean not null default false;
--   3. update products p set category_id = c.id from categories c
--        where c.slug = case p.category
--          when 'workflow' then 'ai-workflows'
--          when 'course'   then 'courses'
--          when 'ebook'    then 'other-ebooks'
--          when 'offer'    then 'other-digital-resources' end;
--      → if any row is still null: raise exception (no silent bucket)
--   4. update products set is_featured_offer = true
--        where category = 'offer' and status = 'published';   -- old index proved ≤ 1
--   5. alter table products alter column category_id set not null;
--   6. alter table products drop constraint products_category_check;
--      drop index products_listing_idx;
--      drop index products_one_published_offer;
--      alter table products drop column category;
--   7. create the v1.5 indexes (§5) + view + triggers above
--   Orders are untouched: they reference product_id and keep their own title/price snapshots.
```

---

*End of specification v1.6. Next artifact after approval: `plan.md` (implementation plan), then `task.md` (task breakdown).*
