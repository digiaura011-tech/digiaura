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
if [ "$NAV_COUNT" = "5" ]; then pass "primary nav has exactly 5 links"; else fail "primary nav expected 5 links, got $NAV_COUNT"; fi
for label in ">Home<" ">Digital Assets<" ">Ebooks<" ">About<" ">Contact<"; do
  if printf '%s' "$NAV" | grep -qF -- "$label"; then pass "primary nav contains $label"; else fail "primary nav missing $label"; fi
done
for forbidden in ">Offer<" ">Workflow<" ">Course<"; do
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
expect_not_contains "/contact" "<form"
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

echo "[smoke] passed=$PASSED failed=$FAILED"
[ "$FAILED" = "0" ]
