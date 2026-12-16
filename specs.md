# DG AURA — Digital Products Store

## Software Specification Document

**Version:** 1.4 (actual Hostinger resources & deployment verification)
**Date:** 2026-12-15
**Status:** ✅ Approved (v1.1) — v1.2 = consistency fixes; v1.3 = hosting-constraint errata; v1.4 = actual Hostinger resources & deployment verification
**Domain:** `digiaura.digital` *(confirmed)*

### Revision history

| Ver. | Date | Changes |
|---|---|---|
| 1.0 | 2026-10-13 | Initial draft |
| 1.1 | 2026-10-13 | Review fixes: **M1** admin auth model rewritten (app_metadata role, MFA, checkout block); **M2** order writes service-role only, server-side pricing; **M3** `awaiting_payment` order pre-created, `order_no` shown as bank reference; **M4** Supabase Free plan budget with file caps and upgrade triggers; **M5** custom SMTP (Resend) for auth emails, domain corrected; **M6** idempotency via conditional update on pre-created order + compensation rules; **M7** email OTP at checkout + Turnstile + rate limits; **M8** single 24-hour wording. **S1–S9** download route, direct-to-storage uploads, Hostinger notes, data-model corrections, race-safe review, duplicate-transaction control, sanitization, exact-USD rule, middleware guidance. Minor: legal pages, password change, empty states, `/` renders Workflow, SEO/noindex, data retention, admin UX, expanded acceptance criteria. |
| 1.2 | 2026-10-13 | Consistency errata vs. plan/task: FR-4.1 order creation moved to a post-mount `startOrder` server action (no DB writes during render); Resend ceiling corrected to ~20 orders/day (4 locations); Appendix A §6 purge mechanism → `/api/cron/hourly`; errata note for plan-added objects (`otp_codes`, `rate_limits`, bucket-level limits, global OTP cap, token expiry/cap, E3/E4 retry). |
| 1.3 | 2026-12-15 | **Hostinger hosting-constraint errata** — deployment model (Hostinger GitHub deploy primary: Hostinger builds and serves the app; CI-built `.zip` fallback only if prebuilt output is accepted); runtime limits in R1/assumption 8 (one long-running process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers); Node 22 LTS + Next 16.x pins with `next build --webpack` fallback; scheduled GitHub Actions cron primary (bounded batches, well under 120 s, idempotent, plus daily keep-alive); Environments/staging definition; direct-to-storage admin uploads; sharp decompression-bomb guards + 1200 px WebP cover pipeline (`next/image` unoptimized); new env vars and build-time `NEXT_PUBLIC_*` note; `/api/download` redirect-only note. |
| 1.4 | 2026-12-15 | **Actual Hostinger resources recorded** — 1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, PHP workers 20 (not applicable to Node.js), 100 GB/month bandwidth, Singapore; `output: "standalone"`. Manual 24-hour delivery clarified: no automated delivery scheduler, hourly **maintenance** work (cleanup, orphan uploads, failed email retries) via GitHub Actions. Deployment spike (T0.9) acceptance checks added: production build, startup, standalone deployment, RAM under load, concurrent customer/admin requests, complete 5 MB screenshot, no unexpected restarts, 40-process-limit behaviour. AC-13 expanded; R1/assumption 8/§7 updated. |

---

## 1. Overview

### 1.1 Purpose

DG AURA is a web application for selling digital products — AI automations (Workflows), E-books, Courses, and a featured Offer/deal. Customers browse products, open a checkout which pre-creates an order (giving them a **bank-transfer reference number**), pay manually via bank transfer, and submit proof of payment (screenshot + transaction ID) with their contact details — creating an account and being logged in during the same step, after verifying their email with a one-time code. An admin reviews the payment; upon approval the system automatically emails the customer a secure download link for the purchased product — with a single, consistent promise: **delivery within 24 hours of order submission**.

### 1.2 Goals

- Sell digital products with a manual bank-transfer payment flow (no online card gateway).
- Verify each payment manually through an admin dashboard; give customers a bank-reference (`order_no`) for reconciliation.
- Automatically deliver purchased files by email **after manual payment approval**, within the 24-hour commitment (there is **no automated delivery scheduler** — see assumption 5).
- Give customers a simple account area to track order status and download approved products.
- Run on Hostinger (app + domain) with Supabase Cloud (database, auth, file storage).

### 1.3 Target users

| Role | Description |
|---|---|
| **Customer** | Visits the site, browses the four pages, buys one product at a time, submits payment proof, waits for delivery email, downloads the file. |
| **Admin** | Member of the DG AURA team. Provisioned out-of-band with an `admin` role in `app_metadata` (set only via service role) + mandatory MFA. Logs into `/admin`, reviews payment submissions (with screenshot), approves/rejects them, manages products and payment methods. |

---

## 2. Tech Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | **Next.js** (App Router, TypeScript, current stable release) | Product pages, checkout, account area, admin dashboard |
| Styling | **Tailwind CSS** | Responsive, modern UI |
| Database | **Supabase PostgreSQL** (Free plan at launch — see §8) | Products, orders, payment methods, profiles |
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

Primary navigation (left to right, fixed order):

```
Workflow  |  E-book  |  Offer  |  Course
```

| Route | Page | Notes |
|---|---|---|
| `/` | **Renders the Workflow page directly** (HTTP 200, no redirect) | No separate homepage; logo also links to `/` |
| `/workflow` | AI Automations listing | Grid of Workflow product cards |
| `/ebook` | E-books listing | Grid of E-book product cards |
| `/offer` | Offer page | The **single featured deal** (original vs. sale price); empty state: "A new offer is coming soon" + links to other categories |
| `/course` | Courses listing | Grid of Course product cards |
| `/product/[slug]` | Product detail | Description, price, cover image, **Buy Now** → checkout |
| `/checkout/[slug]` | Checkout / payment page | Pre-creates order, shows `order_no` + payment instructions + proof form + OTP (see FR-4) |
| `/login` | Customer login | Turnstile + rate-limited |
| `/forgot-password` | Password reset request | Sent via Supabase custom SMTP (Resend) |
| `/reset-password` | Set new password | Supabase recovery link |
| `/account` | My Account | Order list with status, download buttons, password change (protected, `noindex`) |
| `/admin` | Admin dashboard | Review queue + counters (protected, `noindex`) |
| `/admin/orders/[id]` | Admin order detail | Screenshot, approve/reject (protected) |
| `/admin/products` | Product management | CRUD (protected) |
| `/admin/payment-methods` | Payment method management | CRUD (protected) |
| `/terms`, `/privacy`, `/refund-policy` | Legal pages | Static; **draft wording — requires legal review before launch** (see R10) |
| `/sitemap.xml`, `/robots.txt` | SEO | sitemap lists published products; robots disallows `/admin`, `/account`, `/checkout` |

**SEO:** per-product `<title>`, meta description, and Open Graph tags from title/tagline/cover image. `noindex` on `/admin`, `/account`, `/checkout`, `/login`.

**Empty states:** every category listing and the Offer page defines a friendly empty state ("Products coming soon — contact us at …") rather than a blank grid.

**Footer:** contact email, copyright, links to Terms / Privacy / Refund Policy, login.

---

## 4. Functional Requirements

### FR-1: Product listings (Workflow, E-book, Course)

- FR-1.1 Each listing page shows a responsive grid of **published** products of that category: cover image, title, short tagline, price in USD.
- FR-1.2 Clicking a card opens the product detail page `/product/[slug]`.
- FR-1.3 Draft and archived products are never visible to customers.
- FR-1.4 Products ordered by admin-controlled sort order (fallback: newest first).
- FR-1.5 Seed catalog (§10) is inserted on first setup so pages are never empty.

### FR-2: Offer page

- FR-2.1 Displays **one featured deal**: title, description (what's included), cover image, **original price struck through** next to the sale price (USD), Buy Now button.
- FR-2.2 Modeled as a product with `category = 'offer'` + `compare_at_price_usd`. Enforced by a **partial unique index**: only one published offer at a time; publishing a new offer unpublishes the previous one **in the same transaction**.
- FR-2.3 A bundle offer is delivered as one file (e.g., a ZIP); included items are also listed in the description.
- FR-2.4 **Empty state:** if no offer is published, show "A new offer is coming soon" with links to the other categories (never a broken page).

### FR-3: Product detail page

- FR-3.1 Cover image, title, sanitized markdown description, price (and compare-at price if set), category badge, **Buy Now**.
- FR-3.2 Per-product metadata + Open Graph tags (§3).
- FR-3.3 Buy Now → `/checkout/[slug]`.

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
- FR-6.3 **Review queue** (`/admin`): counters (pending, approved today, total revenue) + table of orders, newest first, filterable by status/category. **Orders pending >20 hours are highlighted red** (safeguard for the 24-hour promise, M8). Nav shows a **pending-count badge**.
- FR-6.4 **Order detail** (`/admin/orders/[id]`): customer info, `order_no`, transaction ID, payment method, **screenshot at full size** (signed URL), duplicate-transaction warning (FR-6.6), admin notes, actions:
  - **Approve** → conditional update `WHERE status='pending'` (S5); if a row is returned, mark `reviewed_by`, then send **E3**. Zero rows ⇒ "already reviewed" conflict message.
  - **Reject** → required reason modal → conditional update → send **E4**.
  - Actions only while `status = 'pending'`.
  - **Resend delivery email** button on approved orders (visible when `delivery_email_sent_at` is null or on demand).
- FR-6.5 **Products CRUD** (`/admin/products`): category, title, slug (auto, unique), tagline, description (markdown), price, compare-at price (offer), cover image upload and **file upload ≤ 50 MB** (hard validation — see §8) — **both cover images and product files upload direct to Supabase Storage via service-role-minted signed upload URLs** (same pattern as FR-4.8); the Next.js server only receives the storage path, validates it, and records it — **file bytes never pass through a server action**; cover images are **resized at upload time to max 1200 px wide (WebP)** using the sharp safety settings of FR-4.8, status `draft | published | archived`, sort order. **Archive instead of delete when orders exist** (fixes S4). Publishing an offer auto-unpublishes the previous one in the same transaction.
- FR-6.6 **Duplicate-proof control (S6):** unique partial index on `(payment_method_id, transaction_id)` for `status IN ('pending','approved')`; on conflict the submit is rejected with "This transaction ID was already used." Admin order view also warns when the transaction ID matches any other order (including rejected ones).
- FR-6.7 **Payment methods CRUD** (`/admin/payment-methods`): name, instructions, optional logo, sort order, active toggle. System banner if zero active methods (checkout is unusable).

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
  - `products`: public `SELECT` of `published` rows only; writes service-role only.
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

create table products (
  id                  uuid primary key default gen_random_uuid(),
  category            text not null check (category in ('workflow','ebook','course','offer')),
  title               text not null,
  slug                text not null unique,
  tagline             text,
  description         text,                     -- markdown, rendered sanitized (S7)
  price_usd           numeric(10,2) not null check (price_usd >= 0),
  compare_at_price_usd numeric(10,2),           -- offer sale display
  cover_image_path    text,                     -- bucket: product-images (public)
  file_path           text,                     -- bucket: products (private)
  file_name           text,
  file_size_bytes     bigint check (file_size_bytes <= 52428800),  -- 50 MB cap (M4)
  status              text not null default 'draft'
                      check (status in ('draft','published','archived')),
  sort_order          int not null default 0,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);
create index products_listing_idx on products (category, status, sort_order);
create unique index products_one_published_offer on products (category)
  where category = 'offer' and status = 'published';               -- S4/FR-2.2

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
  user_id                uuid not null references profiles(id),
  product_id             uuid not null references products(id),
  product_title          text not null,        -- S4 snapshot
  payment_method_id      uuid references payment_methods(id),
  payment_method_name    text,                 -- S4 snapshot
  amount_usd             numeric(10,2) not null,   -- snapshotted server-side (M2)
  full_name              text not null,
  email                  text not null,        -- snapshot
  phone                  text not null,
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
  last_downloaded_at     timestamptz,          -- S1 audit
  download_count         int not null default 0,
  created_at             timestamptz default now(),
  updated_at             timestamptz default now()
);
create index orders_user_idx        on orders (user_id);
create index orders_status_created_idx on orders (status, created_at);   -- queue + >20h highlight
create unique index orders_one_txn  on orders (payment_method_id, transaction_id)
  where status in ('pending','approved') and transaction_id is not null; -- S6
```

**Supporting objects (Appendix A has full SQL):**
- Trigger `handle_new_user()` → creates the `profiles` row on signup (S4).
- RLS enabled on **all four tables** with the policies of FR-8.3.
- Storage policies for the four buckets of FR-8.4.

**Design notes:**
- `awaiting_payment` orders are created at checkout open (M3) and purged after 48h.
- Price is snapshotted twice: at order creation (server-side read) — the client can never influence it (M2).
- `order_no` uniqueness comes from a Postgres sequence (no app-code races, S4); the year segment is cosmetic (no yearly reset).
- **Idempotency (M6):** the pre-created order id is the idempotency token; `WHERE status='awaiting_payment'` makes submission exactly-once. No separate `idempotency_key` column (documented deviation — redundant under M3's design).
- **Errata — plan-level additions (v1.2):** `plan.md`/`task.md` extend this schema with the **`otp_codes`** table (custom HMAC-keyed OTP, no client RLS policies), the **`rate_limits`** table (DB-backed counters for OTP/login), **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types`** on `payment-proofs`, a **global daily OTP send cap**, **`download_token_hash` expiry (90 days) + 50-download cap**, and **hourly retry (≤3) of failed E3/E4** sends. These hardening items are additive and do not change any approved requirement; full detail in plan.md §3–4.

---

## 6. Key User Flows

### 6.1 Purchase flow (happy path)

```
Browse /workflow | /ebook | /course | /offer
  → Product detail (/product/[slug])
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

---

## 7. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Responsive | Fully usable 360 px → 1440 px; grids collapse to one column on mobile |
| Performance | Cover images pre-resized to **max 1200 px wide, WebP** at admin upload; served with `next/image` **unoptimized** (or a plain `<img>`) — **no Next.js runtime image optimizer on this host**; lean first-load JS; Lighthouse ≥ 85 on product pages |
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

1. **No separate homepage** — `/` renders the Workflow page directly (HTTP 200).
2. **No cart** — one product per order.
3. Only one published Offer at a time (partial unique index enforces it).
4. One deliverable file per product (bundles = one ZIP, ≤ 50 MB).
5. The 24-hour clock is a **manual team process commitment from submission** — there is **no automated delivery scheduler**; E3 is sent when an admin approves. The app supports the promise with the >20h admin highlight. Hourly **maintenance** work only — abandoned-order cleanup, orphan uploads, failed E3/E4 retries — runs via `/api/cron/hourly`, triggered by a scheduled GitHub Actions workflow; it never initiates a first delivery.
6. Supabase **Free** at launch with the caps/risks of §8; Resend **Free** (~20 orders/day).
7. Domain is **`digiaura.digital`** *(confirmed)*; Resend domain verification + SPF/DKIM/DMARC done before launch.
8. Hostinger **managed Node.js hosting builds and serves the app itself** (GitHub deploy primary: Hostinger installs dependencies, runs the build script, and starts the Next.js standalone server; a CI-built `.zip` is a fallback only if Hostinger accepts prebuilt output — verify in T0.3). **Node 22 LTS** (`engines`) and **Next.js 16.x** (`output: "standalone"` in `next.config.ts`) are pinned; if the Turbopack build fails on Hostinger, the documented fallback is `next build --webpack`. The exact **startup command and deployment directory** are documented and verified in T0.3/T0.9. Runtime constraints: **one long-running Node process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers**. Current plan resources: **1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, 100 GB/month bandwidth, Singapore** (PHP workers 20 — not applicable to Node.js); see R1.
9. Customer support is handled by email (support address in all templates and footer).
10. Admin provisioning is a manual script run by the team (no self-serve admin registration).

### Out of scope (v1)

- Online card/crypto gateways, cart, coupons, subscriptions
- Refund processing automation, multi-currency, multi-language, tax/VAT
- Reviews, wishlist, affiliates, blog, mobile apps, push notifications
- Automated 24-hour **delivery** scheduler/cron (delivery is approval-triggered; the hourly maintenance job only cleans up and retries — it never sends a first delivery)
- Self-serve admin MFA recovery flows (manual support recovery)

---

## 10. Seed Catalog (initial content)

| Category | Seed items | Suggested price |
|---|---|---|
| Workflow | 2 AI automations (e.g. "Lead Follow-up Automation", "Content Repurposing Workflow") | $29 – $49 |
| E-book | 1–2 e-books | $12 – $19 |
| Course | 1 course | $99 – $149 |
| Offer | 1 bundle (course + e-book) | sale $79 / was $149 |

Seed files are placeholder PDFs ≤ 50 MB; admin replaces them with real deliverables before launch.

---

## 11. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Hostinger managed Node.js limits: **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** (PHP workers 20 — not used by Node.js), **one long-running Node process per site, 120-second request timeout, no inbound WebSockets, no always-running background workers**, Turbopack build failures | **Primary: Hostinger GitHub deploy** — Hostinger installs deps, runs the build, starts the standalone server (Node **22 LTS** + Next **16.x** pinned, `output: "standalone"`; `next build --webpack` fallback if Turbopack fails). **Fallback: Linux-CI standalone `.zip`** only if Hostinger accepts prebuilt output (verify T0.3). Resources protected by design: direct-to-storage uploads (no file bytes through Node), redirect-only downloads, sharp `concurrency(1)`, bounded cron batches well under 120 s. The 10 GB disk hosts the app (build + runtime), not customer files (Supabase Storage, §8). Scheduled work runs **outside** the site via GitHub Actions — no background workers. All limits checked with real load in T0.9; **VPS is the final fallback** if the plan cannot sustain traffic |
| R2 | Manual-transfer fraud / fake screenshot | Manual approval always; stored screenshot + txn ID; **duplicate-transaction uniqueness + admin warning (S6)**; never auto-approve |
| R3 | Email delivery failure | Post-commit sends, `delivery_email_error` on order, admin Resend button, E2 keeps team informed |
| R4 | Download link shared publicly | Hashed, revocable per-order token; 60-second signed URL redirect; `download_count` audit |
| R5 | Supabase Free caps (50 MB/file, 1 GB, egress, pausing, no backups) | §8 caps enforced in schema; upgrade triggers; weekly pg_dump + local file archive |
| R6 | Weak customer passwords | Min 8 chars; Supabase auth rate limits; Turnstile |
| R7 | Checkout abuse / enumeration / pre-registration | **Email OTP ownership proof (M7)**, silent sign-in for existing accounts, Turnstile, rate limits, admin-email checkout block |
| R8 | Resend Free limits (100/day) | ~20 orders/day ceiling (≥4 emails/order + resends/resets); 70–80 % alert → upgrade path documented (FR-7.4) |
| R9 | Hostinger proxy body-size limits | Direct-to-storage uploads bypass the proxy (S2) |
| R10 | Legal wording unreviewed | Draft Terms/Privacy/Refund pages shipped; **counsel review required before launch** |

---

## 12. Acceptance Criteria (v1 sign-off)

1. All four nav pages render with seeded products; drafts/archived hidden; empty states shown when applicable; `/` renders Workflow (200).
2. **Checkout:** pre-created `awaiting_payment` order displays `order_no` as bank reference; OTP required; Turnstile active; exact-USD notice visible; 6 MB screenshot **rejected**; 5 MB screenshot accepted after magic-byte check.
3. **M1 test:** an account registered with an admin email **cannot** reach `/admin` (no role in `app_metadata`) and is blocked at checkout; a non-allowlisted user with a forged/absent role gets 403 in middleware **and** in server actions; admin login enforces MFA.
4. **M2 test:** a customer JWT calling Supabase REST **cannot** insert an order or update `status`/`amount_usd` of any order (403); public anon key cannot read `payment-proofs`/`products` objects.
5. **Double-submit test:** two rapid submits of the same checkout produce exactly one `pending` order.
6. **Resend-failure test:** order still becomes `pending` when Resend errors; error visible in admin UI; Resend button succeeds on retry.
7. Admin (role + MFA) can view the screenshot, approve → E3 with a **working** download link; reject → E4 with reason; two simultaneous reviews resolve to exactly one outcome (race test).
8. **Duplicate txn test:** reusing a `(payment_method_id, transaction_id)` on a pending/approved order is blocked and warned in admin.
9. `/account` shows correct statuses (incl. awaiting-payment with purge after 48h); Download works; password change works.
10. Products and payment methods fully manageable from admin UI (offer uniqueness enforced; archive-not-delete with orders).
11. E-mails E0–E5 verified end-to-end with `digiaura.digital` domain (SPF/DKIM/DMARC pass); Supabase password reset arrives via custom SMTP.
12. SEO/noindex/robots/sitemap present; legal pages live; responsive on mobile and desktop; English/USD throughout.
13. Deployed on Hostinger with Supabase Cloud, custom domain live, HTTPS enabled — **and the T0.9 deployment checks pass on the real host: production build, application startup, standalone deployment (documented startup command + deployment directory), RAM under 1 GB, simultaneous customer/admin requests, a complete 5 MB screenshot upload, no unexpected Node.js restarts, and observed 40-process-limit behaviour.**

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

-- products: public read of published rows only
create policy products_public_read on products
  for select using (status = 'published');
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
--          payment_method_id = $pm, payment_method_name = $pm_name,
--          transaction_id = $txn, screenshot_path = $path,
--          full_name = $name, phone = $phone, updated_at = now()
--    where id = $order_id
--      and status = 'awaiting_payment'          -- exactly-once guard
--      and user_id = $user_id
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
```

---

*End of specification v1.4. Next artifact after approval: `plan.md` (implementation plan), then `task.md` (task breakdown).*
