#!/usr/bin/env bash
# State-change smoke checks (M2/M3): featured-offer empty state, inactive
# subcategory hiding + reactivation, and draft product hiding (storefront +
# checkout 404s).
# Usage: BASE_URL=http://127.0.0.1:3100 DB_URL=postgresql://... bash scripts/smoke-storefront-states.sh
set -uo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3100}"
DB_URL="${DB_URL:-}"
TMP_DIR="$(mktemp -d)"
BODY="$TMP_DIR/body.html"
PASSED=0
FAILED=0

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if [ -z "$DB_URL" ]; then
  echo "[smoke-states] DB_URL is required"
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

fetch_contains() {
  local path="$1" needle="$2" code
  code="$(curl -sS -o "$BODY" -w '%{http_code}' "$BASE_URL$path")"
  if [ "$code" = "200" ] && grep -qF -- "$needle" "$BODY"; then
    pass "GET $path contains: $needle"
  else
    fail "GET $path (status $code) missing: $needle"
  fi
}

fetch_not_contains() {
  local path="$1" needle="$2" code
  code="$(curl -sS -o "$BODY" -w '%{http_code}' "$BASE_URL$path")"
  if [ "$code" = "200" ] && ! grep -qF -- "$needle" "$BODY"; then
    pass "GET $path does not contain: $needle"
  else
    fail "GET $path (status $code) unexpectedly contains: $needle"
  fi
}

expect_status() {
  local path="$1" expected="$2" code
  code="$(curl -sS -o "$BODY" -w '%{http_code}' "$BASE_URL$path")"
  if [ "$code" = "$expected" ]; then
    pass "GET $path -> $expected"
  else
    fail "GET $path expected $expected, got $code"
  fi
}

echo "[smoke-states] Featured Offer empty state (FR-2.4)"
sql "update public.products set is_featured_offer = false where is_featured_offer = true;"
fetch_contains "/" "A new offer is coming soon"
fetch_contains "/" "/digital-assets"
fetch_contains "/" "/ebooks"
sql "update public.products set is_featured_offer = true where slug = 'digital-business-starter-bundle';"
fetch_contains "/" "Digital Business Starter Bundle"

echo "[smoke-states] Draft product hidden (FR-3.4)"
sql "update public.products set status = 'draft' where slug = 'lead-follow-up-automation';"
fetch_not_contains "/digital-assets" "Lead Follow-up Automation"
expect_status "/product/lead-follow-up-automation" 404
expect_status "/checkout/lead-follow-up-automation" 404
sql "update public.products set status = 'published' where slug = 'lead-follow-up-automation';"
fetch_contains "/digital-assets" "Lead Follow-up Automation"
expect_status "/checkout/lead-follow-up-automation" 200

echo "[smoke-states] Inactive subcategory hides products + restores on reactivation (AC-13)"
sql "update public.categories set is_active = false where slug = 'courses';"
fetch_not_contains "/digital-assets" "Practical AI for Small Teams"
fetch_not_contains "/digital-assets" "Courses"
expect_status "/product/practical-ai-for-small-teams" 404
expect_status "/checkout/practical-ai-for-small-teams" 404
# Inactive slug is ignored by the listing filter (FR-1.8)
fetch_contains "/digital-assets?subcategory=courses" "Lead Follow-up Automation"
sql "update public.categories set is_active = true where slug = 'courses';"
fetch_contains "/digital-assets" "Practical AI for Small Teams"
expect_status "/product/practical-ai-for-small-teams" 200
expect_status "/checkout/practical-ai-for-small-teams" 200
# category_id is preserved across deactivate/reactivate (AC-13)
CATEGORY_OK="$(psql "$DB_URL" -t -A -c "select count(*) from public.products p join public.categories c on c.id = p.category_id where p.slug = 'practical-ai-for-small-teams' and c.slug = 'courses';")"
if [ "$CATEGORY_OK" = "1" ]; then pass "product category_id preserved after reactivation"; else fail "product category_id lost"; fi

echo "[smoke-states] passed=$PASSED failed=$FAILED"
[ "$FAILED" = "0" ]
