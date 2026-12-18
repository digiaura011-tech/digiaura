# DG AURA — Ops Runbook

> **Scope:** this file is created in **M4 (T4.5/T4.6)** with the email-quota
> guard. The backup, purge, keep-alive and admin-provisioning sections land with
> **T8.7/T8.8** (M8) and will be appended here — do not treat their absence as
> "not required".

Last updated: 2026-12-19

## Email quota — Resend Free plan (FR-7.4)

### Plan limits

| Service | Limit | Notes |
|---|---|---|
| Resend Free | **100 emails/day**, **3 000/month** | Counts **every** message, including E5 password resets sent through Supabase SMTP (same Resend account) |
| Supabase Auth SMTP (custom → `smtp.resend.com`) | **30 messages/hour** | Own Supabase limit on top of the Resend quota; applies to E5 only |

### Quota math (T4.6)

- One successful order costs **at least 4 emails**: **E0** (checkout OTP) +
  **E1** (order received) + **E2** (admin alert) + **E3** (approval + download).
- Extras that share the same budget: OTP resends (up to 3 per order per 10 min),
  **E4** on rejection, **E5** password resets, and hourly **E3/E4** retries
  (≤ 3 attempts per order).
- Practical ceiling: `100 ÷ 4 = 25` orders/day theoretical, **~20 orders/day**
  after resends/resets — this is the number to plan inventory and marketing
  around (R8).
- Monthly: `3 000 ÷ 4 = 750` orders/month theoretical; the **daily** cap binds
  first, so plan around ~20/day.

### Where the counter lives and how it is logged (T4.5)

- **Durable counter:** `rate_limits` bucket **`email:day:<UTC YYYY-MM-DD>`**
  (atomic `rate_limit_hit`, service-role only, limit 100, 86 400 s window).
  An in-memory per-day counter is the fallback when no service client is
  available (e.g. unit tests).
- **Every send logs one line** after the attempt (attempted sends count — Resend
  counts attempts too):

  ```
  [email:quota] day=2026-12-19 kind=E1 sent=75/100 remaining=25
  ```

- **Alert at ≥ 70 %** (`EMAIL_QUOTA_ALERT_AT`), matching this runbook's
  70–80 % upgrade trigger (R8):

  ```
  [email:quota] 75/100 emails used today (75%) — review docs/ops-runbook.md and decide on a Resend upgrade
  ```

- **Past 100/day** the sender returns `daily email quota reached (100/day)`
  without calling Resend. Checkout/orders are **never** failed by this: E1/E2
  failures are written to `orders.delivery_email_error` (FR-7.3, AC-17e) and the
  customer still gets a `pending` order; OTP (E0) failures are surfaced as a
  retry message.

### Procedure when the alert fires (70–80 %)

1. Confirm the day's usage: log lines above, or
   `select * from rate_limits where bucket = 'email:day:<date>';` (service role).
2. Triage what is consuming quota: E0 resends spike (customers not receiving
   mail — check Resend Activity/logs), a bulk action, or genuinely high order
   volume.
3. **Decide on the Resend upgrade** (paid tier) — this is the documented R8
   trigger. Record the decision here with the date.
4. If the hard cap is hit: customers can still complete checkout (orders are
   created and `pending`); non-urgent emails are delayed; E3/E4 retries continue
   hourly (≤ 3 attempts/order) and succeed once a new UTC day resets the counter.

### Monthly check (with the 3 000/month budget)

- Resend dashboard → Usage: compare sent vs 3 000; if a month trends above
  ~80 % (`~600 orders` equivalent), upgrade before the daily cap becomes a
  day-to-day constraint.
- Supabase → Authentication → Logs: E5 SMTP failures (30/hour limit or
  credential problems).

## Email delivery troubleshooting

| Symptom | Where to look | Fix |
|---|---|---|
| E1/E2 missing after checkout | `orders.delivery_email_error` (admin UI shows it with a **Resend** button, FR-7.3) | Fix the cause (quota/key/DNS), then use the Resend button (M6) or let E3/E4 retries handle delivery emails |
| E3/E4 missing after approval/rejection | `delivery_email_attempts` / `delivery_email_error` | Hourly `/api/cron/hourly` retries ≤ 3 attempts, then leaves the order flagged for the Resend button |
| `[email:quota] blocked` in logs | Daily quota reached | Follow the procedure above; the counter resets at the next UTC day |
| `resend 401` | `RESEND_API_KEY` | Rotate/verify the key in hPanel (T8.1) and `.env.local` |
| Auth emails (E5) not arriving | Supabase Auth logs + Resend Activity | Custom SMTP credentials (T4.4/T8.4) + SPF/DKIM/DMARC for `digiaura.digital` (T0.4) |
| Local dev sends nothing | `EMAIL_DEV_MODE=true` | Expected: the full payload (incl. OTP code) is logged as `[email:dev]`; production rejects `EMAIL_DEV_MODE=true` at boot |

## Pending sections (M8 — T8.7 / T8.8)

To be written when they are implemented: weekly `pg_dump` + Storage file
mirror (pg_dump does **not** cover Storage), monthly screenshot purge + deletion
requests, daily Supabase keep-alive ping and pause/upgrade trigger, admin
provisioning, delivery-email Resend-button operations, and the Category
Management note (fixed roots; deactivating a subcategory hides its products
until reactivated).
