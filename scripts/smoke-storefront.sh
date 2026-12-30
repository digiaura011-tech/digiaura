#!/usr/bin/env bash
# Storefront HTTP smoke checks (M2: T2.1–T2.9). Runs against a production
# standalone server backed by a migrated + seeded Supabase database.
# Usage: BASE_URL=http://127.0.0.1:3100 bash scripts/smoke-storefront.sh
set -uo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3100}"
TMP_DIR="$(mktemp -d)"
BODY="$TMP_DIR/body.html"
HEADERS="$TMP_DIR/headers.txt"
PASSED=0
FAILED=0

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

pass() {
  PASSED=$((PASSED + 1))
  echo "  PASS  $1"
}

fail() {
  FAILED=$((FAILED + 1))
  echo "  FAIL  $1"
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

expect_not_contains() {
  local path="$1" needle="$2" code
  code="$(fetch "$path")"
  if [ "$code" = "200" ] && ! grep -qF -- "$needle" "$BODY"; then
    pass "GET $path does not contain: $needle"
  else
    fail "GET $path (status $code) unexpectedly contains: $needle"
  fi
}

expect_redirect() {
  local path="$1" expected_location="$2" code location
  code="$(curl -sS -o /dev/null -D "$HEADERS" -w '%{http_code}' "$BASE_URL$path")"
  location="$(grep -i '^location:' "$HEADERS" | head -1 | tr -d '\r' | sed 's/^[Ll]ocation: *//')"
  # Next.js may emit a relative Location or an absolute URL ending with it.
  if [ "$code" = "301" ]; then
    case "$location" in
      "$expected_location"|*"$expected_location")
        pass "GET $path -> 301 $location"
        return
        ;;
    esac
  fi
  fail "GET $path expected 301 $expected_location, got $code '$location'"
}

# Same as expect_redirect but with an explicit status (proxy redirects are 307).
expect_redirect_status() {
  local path="$1" expected_code="$2" expected_location="$3" code location
  code="$(curl -sS -o /dev/null -D "$HEADERS" -w '%{http_code}' "$BASE_URL$path")"
  location="$(grep -i '^location:' "$HEADERS" | head -1 | tr -d '\r' | sed 's/^[Ll]ocation: *//')"
  if [ "$code" = "$expected_code" ] && printf '%s' "$location" | grep -qF -- "$expected_location"; then
    pass "GET $path -> $expected_code $location"
  else
    fail "GET $path expected $expected_code with '$expected_location', got $code '$location'"
  fi
}

# Header assertion for non-200 responses (e.g. the download route's 401/404).
expect_status_header() {
  local path="$1" expected_code="$2" header="$3" expected="$4" code value
  code="$(curl -sS -o /dev/null -D "$HEADERS" -w '%{http_code}' "$BASE_URL$path")"
  value="$(grep -i "^$header:" "$HEADERS" | head -1 | tr -d '\r' | sed "s/^[^:]*: *//")"
  if [ "$code" = "$expected_code" ] && printf '%s' "$value" | grep -qiF -- "$expected"; then
    pass "GET $path ($code) header $header includes: $expected"
  else
    fail "GET $path expected $expected_code with $header '$expected', got $code '$value'"
  fi
}

expect_header() {
  local path="$1" header="$2" expected="$3" code value
  code="$(fetch "$path")"
  value="$(grep -i "^$header:" "$HEADERS" | head -1 | tr -d '\r' | sed "s/^[^:]*: *//")"
  if [ "$code" = "200" ] && printf '%s' "$value" | grep -qiF -- "$expected"; then
    pass "GET $path header $header includes: $expected"
  else
    fail "GET $path header $header expected '$expected', got '$value'"
  fi
}

first_pos() {
  local needle="$1"
  grep -boF -- "$needle" "$BODY" | head -1 | cut -d: -f1
}

expect_order() {
  local path="$1"; shift
  local a="$1" b="$2"
  local code pa pb
  code="$(fetch "$path")"
  pa="$(first_pos "$a")"
  pb="$(first_pos "$b")"
  if [ "$code" = "200" ] && [ -n "$pa" ] && [ -n "$pb" ] && [ "$pa" -lt "$pb" ]; then
    pass "GET $path order: $a before $b"
  else
    fail "GET $path order: expected $a ($pa) before $b ($pb)"
  fi
}

echo "[smoke] waiting for $BASE_URL"
READY=0
for _ in $(seq 1 60); do
  if curl -sS -o /dev/null "$BASE_URL/robots.txt" 2>/dev/null; then
    READY=1
    break
  fi
  sleep 1
done
if [ "$READY" != "1" ]; then
  echo "[smoke] server did not become ready at $BASE_URL"
  exit 1
fi

echo "[smoke] Navigation + Home (AC-1/AC-2/AC-7)"
expect_status "/" 200
fetch "/" >/dev/null
NAV="$(perl -0777 -ne 'if (m{<nav aria-label="Primary"[^>]*>(.*?)<\/nav>}s) { print $1 }' "$BODY")"
NAV_COUNT="$(printf '%s' "$NAV" | grep -o '<a ' | wc -l | tr -d ' ')"
# UI redesign: the logo links Home; the primary nav holds the four sections.
if [ "$NAV_COUNT" = "4" ]; then pass "primary nav has exactly 4 links"; else fail "primary nav expected 4 links, got $NAV_COUNT"; fi
if grep -qF -- 'href="/"' "$BODY"; then pass "header logo links Home"; else fail "header logo link to / missing"; fi
if grep -q 'action="/search"' "$BODY"; then pass "header search form posts to /search"; else fail "header search form missing"; fi
for label in ">Digital Assets<" ">Ebooks<" ">About<" ">Contact<"; do
  if printf '%s' "$NAV" | grep -qF -- "$label"; then pass "primary nav contains $label"; else fail "primary nav missing $label"; fi
done
for forbidden in ">Home<" ">Offer<" ">Workflow<" ">Course<"; do
  if printf '%s' "$NAV" | grep -qF -- "$forbidden"; then fail "primary nav must not contain $forbidden"; else pass "primary nav does not contain $forbidden"; fi
done
expect_contains "/" "Featured Offer"
expect_contains "/" "Digital Business Starter Bundle"
expect_contains "/" '$149'
expect_contains "/" '$79'
expect_contains "/" "Buy Now"
expect_contains "/" "Newest products"
expect_contains "/" "Lead Follow-up Automation"
expect_contains "/" "Freelance Pricing Playbook"
fetch "/" >/dev/null
NEWEST_SECTION="$(perl -0777 -ne 'if (m{id="newest-heading".*?<\/section>}s) { print $& }' "$BODY")"
if printf '%s' "$NEWEST_SECTION" | grep -qF -- "digital-business-starter-bundle"; then
  fail "Home newest section must exclude the featured offer"
else
  pass "Home newest section excludes the featured offer"
fi
expect_contains "/" "mailto:digiaura011@gmail.com"

echo "[smoke] Listings (AC-3/AC-4/AC-7/AC-8/AC-15)"
expect_status "/digital-assets" 200
expect_contains "/digital-assets" "Lead Follow-up Automation"
expect_contains "/digital-assets" "Content Repurposing Workflow"
expect_contains "/digital-assets" "Practical AI for Small Teams"
expect_contains "/digital-assets" "Digital Business Starter Bundle"
expect_not_contains "/digital-assets" "Freelance Pricing Playbook"
expect_not_contains "/digital-assets" "The AI-First Solopreneur"
expect_contains "/digital-assets" "Digital Assets"
expect_contains "/ebooks" "Freelance Pricing Playbook"
expect_contains "/ebooks" "The AI-First Solopreneur"
expect_not_contains "/ebooks" "Lead Follow-up Automation"
expect_not_contains "/ebooks" "Practical AI for Small Teams"
expect_contains "/digital-assets" "/product/lead-follow-up-automation"
expect_contains "/ebooks" "/product/freelance-pricing-playbook"

echo "[smoke] Search / subcategory / price / sort / combined / empty (AC-5/AC-6)"
expect_contains "/digital-assets?q=workflow" "Lead Follow-up Automation"
expect_contains "/digital-assets?q=workflow" "Content Repurposing Workflow"
expect_contains "/digital-assets?q=workflow" "Digital Business Starter Bundle"
expect_not_contains "/digital-assets?q=workflow" "Practical AI for Small Teams"
expect_contains "/ebooks?q=pricing" "Freelance Pricing Playbook"
expect_not_contains "/ebooks?q=pricing" "The AI-First Solopreneur"
expect_contains "/digital-assets?subcategory=courses" "Practical AI for Small Teams"
expect_not_contains "/digital-assets?subcategory=courses" "Lead Follow-up Automation"
expect_contains "/digital-assets?subcategory=does-not-exist" "Lead Follow-up Automation"
expect_contains "/digital-assets?min=10&max=50" "Lead Follow-up Automation"
expect_contains "/digital-assets?min=10&max=50" "Content Repurposing Workflow"
expect_not_contains "/digital-assets?min=10&max=50" "Practical AI for Small Teams"
expect_not_contains "/digital-assets?min=10&max=50" "Digital Business Starter Bundle"
expect_contains "/digital-assets?min=49&max=49" "Lead Follow-up Automation"
expect_contains "/digital-assets?min=100&max=10" "No products match these filters"
expect_contains "/digital-assets?q=zzzznomatch" "No products match these filters"
expect_contains "/digital-assets?q=zzzznomatch" "Reset filters"
expect_contains "/digital-assets?sort=bogus" "Lead Follow-up Automation"
expect_contains "/digital-assets?q=workflow&subcategory=ai-workflows&min=40&max=50&sort=price-desc" "Lead Follow-up Automation"
expect_not_contains "/digital-assets?q=workflow&subcategory=ai-workflows&min=40&max=50&sort=price-desc" "Content Repurposing Workflow"
expect_order "/digital-assets?sort=price-asc" "Content Repurposing Workflow" "Lead Follow-up Automation"
expect_order "/digital-assets?sort=price-asc" "Lead Follow-up Automation" "Digital Business Starter Bundle"
expect_order "/digital-assets?sort=price-asc" "Digital Business Starter Bundle" "Practical AI for Small Teams"
expect_order "/digital-assets?sort=price-desc" "Practical AI for Small Teams" "Digital Business Starter Bundle"
expect_order "/digital-assets?sort=price-desc" "Digital Business Starter Bundle" "Lead Follow-up Automation"
expect_order "/digital-assets" "Digital Business Starter Bundle" "Practical AI for Small Teams"
expect_order "/digital-assets" "Practical AI for Small Teams" "Lead Follow-up Automation"
expect_contains "/digital-assets?q=100%25" "No products match these filters"

echo "[smoke] Product detail (AC-8/AC-9/AC-15)"
expect_status "/product/lead-follow-up-automation" 200
expect_contains "/product/lead-follow-up-automation" "Lead Follow-up Automation"
expect_contains "/product/lead-follow-up-automation" "Digital Assets"
expect_contains "/product/lead-follow-up-automation" "AI Workflows"
expect_contains "/product/lead-follow-up-automation" '$49'
expect_contains "/product/lead-follow-up-automation" "Buy Now"
expect_contains "/product/lead-follow-up-automation" "/checkout/lead-follow-up-automation"
expect_contains "/product/digital-business-starter-bundle" '$149'
expect_contains "/product/digital-business-starter-bundle" '$79'
expect_contains "/product/practical-ai-for-small-teams" "Courses"
expect_status "/product/does-not-exist" 404

echo "[smoke] Static pages + legal (T2.6/T2.8)"
expect_contains "/about" "About"
expect_contains "/contact" "digiaura011@gmail.com"
# Contact has no contact form (spec §3); the only forms are the header/404 GET search forms to /search.
expect_not_contains "/contact" "method=\"post\""
expect_not_contains "/contact" "type=\"email\""
expect_contains "/terms" "Terms of Service"
expect_contains "/privacy" "Privacy Policy"
expect_contains "/privacy" "Supabase"
expect_contains "/privacy" "Resend"
expect_contains "/privacy" "Cloudflare"
expect_contains "/privacy" "12 months"
expect_contains "/refund-policy" "Refund Policy"
expect_contains "/terms" "Draft policy"
expect_contains "/robots.txt" "Disallow: /admin"
expect_contains "/robots.txt" "Disallow: /account"
expect_contains "/robots.txt" "Disallow: /checkout"
expect_contains "/robots.txt" "Disallow: /login"
expect_contains "/robots.txt" "Sitemap: https://digiaura.digital/sitemap.xml"

echo "[smoke] Sitemap (T2.7)"
fetch "/sitemap.xml" >/dev/null
for path in "<loc>https://digiaura.digital/</loc>" "<loc>https://digiaura.digital/digital-assets</loc>" "<loc>https://digiaura.digital/ebooks</loc>" "<loc>https://digiaura.digital/about</loc>" "<loc>https://digiaura.digital/contact</loc>" "<loc>https://digiaura.digital/product/lead-follow-up-automation</loc>" "<loc>https://digiaura.digital/product/freelance-pricing-playbook</loc>"; do
  if grep -qF -- "$path" "$BODY"; then pass "sitemap contains $path"; else fail "sitemap missing $path"; fi
done

echo "[smoke] Legacy 301 redirects (AC-18)"
expect_redirect "/workflow" "/digital-assets"
expect_redirect "/ebook" "/ebooks"
expect_redirect "/course" "/digital-assets?subcategory=courses"
expect_redirect "/offer" "/"

echo "[smoke] Security headers + report-only CSP (T2.9)"
expect_header "/" "x-content-type-options" "nosniff"
expect_header "/" "x-frame-options" "DENY"
expect_header "/" "referrer-policy" "strict-origin-when-cross-origin"
expect_header "/" "permissions-policy" "camera=()"
expect_header "/" "content-security-policy-report-only" "default-src 'self'"
expect_header "/" "content-security-policy-report-only" "https://*.supabase.co"
expect_header "/product/lead-follow-up-automation" "content-security-policy-report-only" "challenges.cloudflare.com"

echo "[smoke] Account area + download route (M5: T5.1-T5.4, AC-17h)"
expect_status "/login" 200
fetch "/login" >/dev/null
if grep -q '<meta name="robots" content="noindex' "$BODY"; then pass "GET /login robots meta is noindex"; else fail "GET /login robots meta is missing noindex"; fi
expect_contains "/login" "Sign in"
expect_contains "/login" "Forgot your password?"
expect_contains "/login" "turnstile-container"
expect_status "/forgot-password" 200
fetch "/forgot-password" >/dev/null
if grep -q '<meta name="robots" content="noindex' "$BODY"; then pass "GET /forgot-password robots meta is noindex"; else fail "GET /forgot-password robots meta is missing noindex"; fi
expect_contains "/forgot-password" "Send reset link"
expect_status "/reset-password" 200
expect_contains "/reset-password" "Set new password"
# Signed-out /account is bounced to /login by proxy.ts (FR-5.1).
expect_redirect_status "/account" "307" "/login"
expect_redirect_status "/account" "307" "next="
# Admin area: signed-out visitors are bounced to /login by proxy.ts, and the
# MFA page is noindex (FR-6.1/FR-6.2, T6.2).
expect_redirect_status "/admin" "307" "/login"
expect_redirect_status "/admin" "307" "next="
expect_redirect_status "/admin/mfa" "307" "/login"
expect_redirect_status "/admin/mfa" "307" "next="
# Download route: no session and no token -> 401, bad id -> 404, both no-referrer (FR-9).
expect_status "/api/download/00000000-0000-4000-8000-000000000099" 401
expect_status_header "/api/download/00000000-0000-4000-8000-000000000099" 401 "referrer-policy" "no-referrer"
expect_status "/api/download/not-a-uuid" 404
# Unknown order is 404 with or without a token — no probing for live orders.
expect_status "/api/download/00000000-0000-4000-8000-000000000099?token=wrong-token" 404

echo "[smoke] passed=$PASSED failed=$FAILED"
[ "$FAILED" = "0" ]
