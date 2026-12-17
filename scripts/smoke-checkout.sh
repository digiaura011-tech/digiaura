#!/usr/bin/env bash
# Checkout HTTP smoke checks (M3: T3.1 read-only render, T3.3 sections/notice,
# T3.4 form shell). Runs against a production standalone server backed by a
# migrated + seeded Supabase database.
#
# Verifies:
#   - GET /checkout/[slug] renders 200 with product, exact-USD notice,
#     24-hour wording, payment-method instructions/IBAN, form shell and noindex
#   - GET /checkout/[unknown] -> 404
#   - GET + prefetch/RSC requests never create orders (FR-4.1: no DB writes
#     during render; orders only appear after the client calls startOrder)
#   - zero active payment methods -> friendly "temporarily unavailable" notice
#
# Usage: BASE_URL=http://127.0.0.1:3100 DB_URL=postgresql://... bash scripts/smoke-checkout.sh
set -uo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3100}"
DB_URL="${DB_URL:-}"
TMP_DIR="$(mktemp -d)"
BODY="$TMP_DIR/body.html"
HEADERS="$TMP_DIR/headers.txt"
PASSED=0
FAILED=0
PM_ID=""
PM_NAME="Checkout Smoke Bank $RANDOM-$$"

cleanup() {
  if [ -n "$DB_URL" ] && [ -n "$PM_ID" ]; then
    psql "$DB_URL" -v ON_ERROR_STOP=0 -q -c "delete from public.payment_methods where id = '$PM_ID';" >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if [ -z "$DB_URL" ]; then
  echo "[smoke-checkout] DB_URL is required"
  exit 1
fi

pass() {
  PASSED=$((PASSED + 1))
  echo "  PASS  $1"
}

fail() {
  FAILED=$((FAILED + 1))
  echo "  FAIL  $1"
}

sql() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -c "$1"
}

order_count() {
  psql "$DB_URL" -t -A -c "select count(*) from public.orders;"
}

fetch() {
  local path="$1"
  curl -sS -o "$BODY" -D "$HEADERS" -w '%{http_code}' "$BASE_URL$path"
}

expect_status() {
  local path="$1" expected="$2" code
  code="$(fetch "$path")"
  if [ "$code" = "$expected" ]; then
    pass "GET $path -> $expected"
  else
    fail "GET $path expected $expected, got $code"
  fi
}

expect_contains() {
  local path="$1" needle="$2" code
  code="$(fetch "$path")"
  if [ "$code" = "200" ] && grep -qF -- "$needle" "$BODY"; then
    pass "GET $path contains: $needle"
  else
    fail "GET $path (status $code) missing: $needle"
  fi
}

echo "[smoke-checkout] waiting for $BASE_URL"
READY=0
for _ in $(seq 1 60); do
  if curl -sS -o /dev/null "$BASE_URL/robots.txt" 2>/dev/null; then
    READY=1
    break
  fi
  sleep 1
done
if [ "$READY" != "1" ]; then
  echo "[smoke-checkout] server did not become ready at $BASE_URL"
  exit 1
fi

echo "[smoke-checkout] Unknown product -> 404; inactive/draft product -> 404 (no order writes)"
ORDERS_BEFORE="$(order_count)"
expect_status "/checkout/does-not-exist-$$" 404
expect_status "/checkout/lead-follow-up-automation" 200
fetch "/checkout/does-not-exist-$$" >/dev/null
if ! grep -Eq 'DGA-[0-9]{4}-[0-9]{5,}' "$BODY"; then
  pass "404 checkout body contains no order reference"
else
  fail "404 checkout body unexpectedly contains an order reference"
fi

echo "[smoke-checkout] Active payment method -> full read-only checkout render"
# Seed has no payment methods; insert a temporary one for the render checks.
PM_ID="$(psql "$DB_URL" -v ON_ERROR_STOP=1 -q -t -A -c "insert into public.payment_methods (name, instructions, sort_order, active) values ('$PM_NAME', E'Account title: DG AURA Smoke\nIBAN: GB33 BUKB 2020 1555 5555 55\nBank: Smoke Test Bank', 0, true) returning id;" | head -n 1 | tr -d '[:space:]')"
if [ -z "$PM_ID" ]; then
  echo "[smoke-checkout] could not insert temporary payment method"
  exit 1
fi

for needle in \
  "Secure checkout" \
  "A. Your order" \
  "B. Payment instructions" \
  "C. Payment proof + account" \
  "Digital Business Starter Bundle" \
  '$79.00' \
  "Transfer exactly \$79.00 USD" \
  "Any sender-side fees are your responsibility." \
  "Delivery within 24 hours of your order." \
  "Bank-transfer reference" \
  "Preparing your order reference" \
  "$PM_NAME" \
  "Account title: DG AURA Smoke" \
  "GB33 BUKB 2020 1555 5555 55" \
  "Copy instructions" \
  "Copy IBAN" \
  "I agree to the" \
  "Terms of Service" \
  "Privacy Policy" \
  "Refund Policy" \
  "Payment screenshot" \
  "Email verification code" \
  "Submit order"; do
  expect_contains "/checkout/digital-business-starter-bundle" "$needle"
done

fetch "/checkout/digital-business-starter-bundle" >/dev/null
if grep -q '<meta name="robots" content="noindex' "$BODY"; then
  pass "GET /checkout/digital-business-starter-bundle robots meta is noindex"
else
  fail "GET /checkout/digital-business-starter-bundle robots meta is missing noindex"
fi
if ! grep -Eq 'DGA-[0-9]{4}-[0-9]{5,}' "$BODY"; then
  pass "SSR checkout body contains no pre-generated order reference"
else
  fail "SSR checkout body unexpectedly contains an order reference"
fi

echo "[smoke-checkout] Second published product renders"
for needle in "Lead Follow-up Automation" "Transfer exactly \$49.00 USD" "Delivery within 24 hours of your order."; do
  expect_contains "/checkout/lead-follow-up-automation" "$needle"
done

echo "[smoke-checkout] Prefetch/RSC GETs and normal GETs create no orders (FR-4.1)"
ORDERS_MID="$(order_count)"
curl -sS -o /dev/null "$BASE_URL/checkout/digital-business-starter-bundle" || true
curl -sS -o /dev/null -H "Next-Router-Prefetch: 1" -H "RSC: 1" "$BASE_URL/checkout/digital-business-starter-bundle" || true
curl -sS -o /dev/null -H "Purpose: prefetch" -H "Sec-Purpose: prefetch" "$BASE_URL/checkout/digital-business-starter-bundle" || true
curl -sS -o /dev/null -H "RSC: 1" "$BASE_URL/checkout/digital-business-starter-bundle" || true
ORDERS_AFTER="$(order_count)"
if [ "$ORDERS_MID" = "$ORDERS_AFTER" ] && [ "$ORDERS_BEFORE" = "$ORDERS_AFTER" ]; then
  pass "order count unchanged before/after render ($ORDERS_AFTER)"
else
  fail "order count changed during render (before=$ORDERS_BEFORE mid=$ORDERS_MID after=$ORDERS_AFTER)"
fi

echo "[smoke-checkout] Zero active payment methods -> friendly unavailable notice"
sql "delete from public.payment_methods where id = '$PM_ID';"
PM_ID=""
ORDERS_NOMETHOD="$(order_count)"
expect_status "/checkout/digital-business-starter-bundle" 200
expect_contains "/checkout/digital-business-starter-bundle" "Checkout is temporarily unavailable"
expect_contains "/checkout/digital-business-starter-bundle" "Digital Business Starter Bundle"
ORDERS_NOMETHOD_AFTER="$(order_count)"
if [ "$ORDERS_NOMETHOD" = "$ORDERS_NOMETHOD_AFTER" ]; then
  pass "unavailable checkout created no orders"
else
  fail "unavailable checkout created orders (before=$ORDERS_NOMETHOD after=$ORDERS_NOMETHOD_AFTER)"
fi

echo "[smoke-checkout] Hourly maintenance endpoint auth + run (T3.12)"
if [ -n "${CRON_SECRET:-}" ]; then
  code="$(curl -sS -o "$BODY" -w '%{http_code}' "$BASE_URL/api/cron/hourly")"
  if [ "$code" = "401" ]; then pass "GET /api/cron/hourly without secret -> 401"; else fail "GET /api/cron/hourly without secret expected 401, got $code"; fi
  code="$(curl -sS -o "$BODY" -w '%{http_code}' -H "x-cron-secret: wrong-secret" "$BASE_URL/api/cron/hourly")"
  if [ "$code" = "401" ]; then pass "GET /api/cron/hourly wrong secret -> 401"; else fail "GET /api/cron/hourly wrong secret expected 401, got $code"; fi
  code="$(curl -sS -o "$BODY" -w '%{http_code}' -H "x-cron-secret: $CRON_SECRET" "$BASE_URL/api/cron/hourly")"
  if [ "$code" = "200" ] && grep -qF '"ok":true' "$BODY"; then pass "GET /api/cron/hourly x-cron-secret -> 200 ok"; else fail "GET /api/cron/hourly x-cron-secret expected 200 ok, got $code: $(head -c 200 "$BODY")"; fi
  code="$(curl -sS -o "$BODY" -w '%{http_code}' -H "Authorization: Bearer $CRON_SECRET" "$BASE_URL/api/cron/hourly")"
  if [ "$code" = "200" ] && grep -qF '"ok":true' "$BODY"; then pass "GET /api/cron/hourly Bearer -> 200 ok"; else fail "GET /api/cron/hourly Bearer expected 200 ok, got $code"; fi
else
  echo "  SKIP  CRON_SECRET not set in smoke environment"
fi

echo "[smoke-checkout] passed=$PASSED failed=$FAILED"
[ "$FAILED" = "0" ]
