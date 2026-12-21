/**
 * tests/rls/run.ts — RLS + category/product guard suite (plan.md T1.8).
 *
 * Runs against a migrated Supabase database using:
 *   service/secret key  -> setup/cleanup + service-role assertions
 *   anon/publishable key -> unauthenticated client
 *   real signed-in users -> authenticated clients (JWT)
 *
 * Targets:
 *   1) Local Supabase CLI (CI): `supabase start && supabase db reset`
 *      (script reads API_URL / ANON_KEY / SERVICE_ROLE_KEY or PUBLISHABLE_KEY / SECRET_KEY)
 *   2) Staging project: set SUPABASE_TEST_URL / SUPABASE_TEST_ANON_KEY /
 *      SUPABASE_TEST_SERVICE_KEY and RLS_TEST_ALLOW_REMOTE=true
 *   3) Locally against .env.local (NEXT_PUBLIC_SUPABASE_URL + keys)
 *
 * Safety: refuses non-local URLs unless RLS_TEST_ALLOW_REMOTE=true. All test
 * rows are prefixed `rls-test-` and cleaned up in a finally block.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createSubcategoryCore,
  deleteSubcategoryCore,
  toggleSubcategoryActiveCore,
  updateSubcategoryCore,
} from "@/lib/admin/categories";
import { saveProductCore } from "@/lib/admin/products";
import { approveOrderCore, rejectOrderCore } from "@/lib/admin/review";
import type { EmailPayload, EmailSender } from "@/lib/email/hooks";
import { CATEGORY_MESSAGES } from "@/lib/validation/category";
import { PRODUCT_MESSAGES } from "@/lib/validation/product";

function loadDotEnvLocal(): void {
  const file = path.join(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

loadDotEnvLocal();

// `supabase status -o env` writes KEY="value" lines; GitHub Actions exports them
// with the quotes intact, so strip surrounding quotes before use.
function cleanEnvValue(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  let trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.length > 0 ? trimmed : undefined;
}

function requireValue(name: string, candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const cleaned = cleanEnvValue(candidate);
    if (cleaned) return cleaned;
  }
  throw new Error(
    `Missing ${name}. Set SUPABASE_TEST_URL/SUPABASE_TEST_ANON_KEY/SUPABASE_TEST_SERVICE_KEY, or NEXT_PUBLIC_SUPABASE_URL + keys in .env.local.`,
  );
}

const url = requireValue("Supabase URL", [
  process.env.SUPABASE_TEST_URL,
  process.env.API_URL,
  process.env.NEXT_PUBLIC_SUPABASE_URL,
]);
const anonKey = requireValue("Supabase anon/publishable key", [
  process.env.SUPABASE_TEST_ANON_KEY,
  process.env.ANON_KEY,
  process.env.PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
]);
const serviceKey = requireValue("Supabase service/secret key", [
  process.env.SUPABASE_TEST_SERVICE_KEY,
  process.env.SERVICE_ROLE_KEY,
  process.env.SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
]);

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(url);
if (!isLocal && process.env.RLS_TEST_ALLOW_REMOTE !== "true") {
  console.error(`[rls] Refusing to run against a remote project (${url}).`);
  console.error(
    "[rls] Use a local Supabase CLI instance or the staging project; set RLS_TEST_ALLOW_REMOTE=true to confirm a non-production remote target.",
  );
  process.exit(1);
}

const baseAuthOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

const service: SupabaseClient = createClient(url, serviceKey, {
  auth: { ...baseAuthOptions },
});
const anon: SupabaseClient = createClient(url, anonKey, {
  auth: { ...baseAuthOptions },
});

type QueryError = { message: string; code?: string };

// Supabase's untyped client narrows `.single()` responses to `never` without a
// generated Database type, so this helper intentionally returns the row as-is.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ok(label: string, query: PromiseLike<{ data: any; error: QueryError | null }>): Promise<any> {
  const result = await query;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.data === null || result.data === undefined) {
    throw new Error(`${label}: no data returned`);
  }
  return result.data;
}

async function expectError(
  label: string,
  query: PromiseLike<{ error: QueryError | null }>,
): Promise<QueryError> {
  const result = await query;
  if (!result.error) {
    throw new Error(`${label}: expected an error but the request succeeded`);
  }
  return result.error;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`,
    );
  }
}

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${name}: ${message}`);
    console.log(`  FAIL  ${name}\n        ${message}`);
  }
}

const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const PREFIX = "rls-test-";

type Tracked = {
  categoryIds: Set<string>;
  productIds: Set<string>;
  paymentMethodIds: Set<string>;
  orderIds: Set<string>;
  userIds: Set<string>;
  storageObjects: Array<{ bucket: string; path: string }>;
};

const created: Tracked = {
  categoryIds: new Set(),
  productIds: new Set(),
  paymentMethodIds: new Set(),
  orderIds: new Set(),
  userIds: new Set(),
  storageObjects: [],
};

function trackObject(bucket: string, objectPath: string): void {
  created.storageObjects.push({ bucket, path: objectPath });
}

async function expectBlocked(
  label: string,
  query: PromiseLike<{ error: QueryError | null }>,
): Promise<void> {
  const error = await expectError(label, query);
  assert(error.message.length > 0, `${label}: error message was empty`);
}

type TestUser = {
  id: string;
  email: string;
  client: SupabaseClient;
};

async function createTestUser(label: string): Promise<TestUser> {
  const email = `${PREFIX}${suffix}-${label}@example.test`;
  const password = `RlsTest!${suffix}-${label}`;
  const { data: createdData, error: createError } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `RLS Test ${label.toUpperCase()}` },
  });
  if (createError) {
    throw new Error(`admin createUser ${label}: ${createError.message}`);
  }
  const user = createdData.user;
  created.userIds.add(user.id);

  const authClient = createClient(url, anonKey, { auth: { ...baseAuthOptions } });
  const { data: signedData, error: signInError } = await authClient.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) {
    throw new Error(`signInWithPassword ${label}: ${signInError.message}`);
  }
  if (!signedData.session?.access_token) {
    throw new Error(`signIn ${label}: no access token`);
  }

  const client = createClient(url, anonKey, {
    auth: { ...baseAuthOptions },
    global: { headers: { Authorization: `Bearer ${signedData.session.access_token}` } },
  });
  return { id: user.id, email, client };
}

async function createCategory(values: Record<string, unknown>) {
  const row = await ok(
    "service insert category",
    service.from("categories").insert(values).select("id, name, slug, parent_id, is_active").single(),
  );
  created.categoryIds.add(row.id);
  return row as {
    id: string;
    name: string;
    slug: string;
    parent_id: string | null;
    is_active: boolean;
  };
}

async function createProduct(values: Record<string, unknown>) {
  const row = await ok(
    "service insert product",
    service.from("products").insert(values).select("id, title, slug, category_id, status").single(),
  );
  created.productIds.add(row.id);
  return row as { id: string; title: string; slug: string; category_id: string; status: string };
}

async function createPaymentMethod(values: Record<string, unknown>) {
  const row = await ok(
    "service insert payment method",
    service.from("payment_methods").insert(values).select("id, name, active").single(),
  );
  created.paymentMethodIds.add(row.id);
  return row as { id: string; name: string; active: boolean };
}

async function housekeeping(): Promise<void> {
  // Clear leftovers from earlier crashed runs (all prefixed rls-test-).
  await service.from("orders").delete().like("email", `${PREFIX}%@example.test`);
  await service.from("products").delete().like("slug", `${PREFIX}%`);
  await service.from("categories").delete().like("slug", `${PREFIX}%`);
  await service.from("payment_methods").delete().like("name", "RLS Test%");
  await service.from("rate_limits").delete().like("bucket", `${PREFIX}%`);

  for (let page = 1; page <= 20; page += 1) {
    const listed = await service.auth.admin.listUsers({ page, perPage: 1000 });
    if (listed.error) break;
    const users = listed.data.users ?? [];
    for (const user of users) {
      if ((user.email ?? "").startsWith(PREFIX)) {
        await service.auth.admin.deleteUser(user.id);
      }
    }
    if (users.length < 1000) break;
  }

  for (const bucket of ["payment-proofs", "products", "product-images", "payment-logos"]) {
    const listed = await service.storage.from(bucket).list("", { limit: 1000, search: PREFIX });
    if (!listed.error && listed.data) {
      const paths = listed.data
        .filter((entry) => entry.name.startsWith(PREFIX))
        .map((entry) => entry.name);
      if (paths.length > 0) {
        await service.storage.from(bucket).remove(paths);
      }
    }
  }
}

async function cleanup(): Promise<void> {
  const byBucket = new Map<string, string[]>();
  for (const item of created.storageObjects) {
    const list = byBucket.get(item.bucket) ?? [];
    list.push(item.path);
    byBucket.set(item.bucket, list);
  }
  for (const [bucket, paths] of byBucket) {
    await service.storage.from(bucket).remove(paths);
  }

  if (created.orderIds.size > 0) {
    await service.from("orders").delete().in("id", [...created.orderIds]);
  }
  if (created.productIds.size > 0) {
    await service.from("products").delete().in("id", [...created.productIds]);
  }
  if (created.categoryIds.size > 0) {
    await service.from("categories").delete().in("id", [...created.categoryIds]);
  }
  if (created.paymentMethodIds.size > 0) {
    await service.from("payment_methods").delete().in("id", [...created.paymentMethodIds]);
  }
  await service.from("rate_limits").delete().like("bucket", `${PREFIX}${suffix}%`);
  for (const userId of created.userIds) {
    await service.auth.admin.deleteUser(userId);
  }
}

const DIGITAL_SUBCATEGORY_SLUGS = [
  "design-assets",
  "mockups",
  "psds",
  "pngs",
  "templates",
  "icons",
  "fonts",
  "textures",
  "text-effects",
  "plugins",
  "ai-tools",
  "ai-workflows",
  "tutorials-guides",
  "courses",
  "other-digital-resources",
];

const EBOOK_SUBCATEGORY_SLUGS = [
  "ai-technology",
  "graphic-design",
  "business-entrepreneurship",
  "digital-marketing",
  "youtube-content-creation",
  "personal-development-habits",
  "other-ebooks",
];

async function main(): Promise<void> {
  console.log(`[rls] target=${url} run=${suffix}`);

  const connectivity = await service.from("categories").select("id").limit(1);
  if (connectivity.error) {
    throw new Error(
      `Database is not ready (apply migrations 0001–0004 first): ${connectivity.error.message}`,
    );
  }

  await housekeeping();

  const userA = await createTestUser("a");
  const userB = await createTestUser("b");

  // ── Seed data + public read model ─────────────────────────────────────────
  let digitalRootId = "";
  let ebooksRootId = "";

  await test("seed roots: exactly two fixed active roots (digital-assets, ebooks)", async () => {
    const roots = await ok(
      "select roots",
      service
        .from("categories")
        .select("id, name, slug, parent_id, is_active")
        .is("parent_id", null)
        .order("sort_order"),
    );
    assertEqual(roots.length, 2, "root category count");
    const digital = roots.find((r: { slug: string }) => r.slug === "digital-assets");
    const ebooks = roots.find((r: { slug: string }) => r.slug === "ebooks");
    assert(digital, "digital-assets root missing");
    assert(ebooks, "ebooks root missing");
    assertEqual(digital.name, "Digital Assets", "Digital Assets root name");
    assertEqual(ebooks.name, "Ebooks", "Ebooks root name");
    assertEqual(digital.is_active, true, "Digital Assets root active");
    assertEqual(ebooks.is_active, true, "Ebooks root active");
    digitalRootId = digital.id;
    ebooksRootId = ebooks.id;
  });

  await test("seed subcategories: all specs §10 subcategories exist under their root and are active", async () => {
    assert(digitalRootId && ebooksRootId, "roots must be loaded first");
    type SubcategoryRow = {
      id: string;
      name: string;
      slug: string;
      parent_id: string | null;
      is_active: boolean;
      sort_order: number;
    };
    const all = (await ok(
      "select subcategories",
      service
        .from("categories")
        .select("id, name, slug, parent_id, is_active, sort_order")
        .in("slug", [...DIGITAL_SUBCATEGORY_SLUGS, ...EBOOK_SUBCATEGORY_SLUGS]),
    )) as SubcategoryRow[];
    const bySlug = new Map<string, SubcategoryRow>(
      all.map((row) => [row.slug, row] as const),
    );
    assertEqual(bySlug.size, DIGITAL_SUBCATEGORY_SLUGS.length + EBOOK_SUBCATEGORY_SLUGS.length, "seeded subcategory count");
    for (const slug of DIGITAL_SUBCATEGORY_SLUGS) {
      const row = bySlug.get(slug);
      assert(row, `missing digital subcategory ${slug}`);
      assertEqual(row.parent_id, digitalRootId, `${slug} parent`);
      assertEqual(row.is_active, true, `${slug} active`);
    }
    for (const slug of EBOOK_SUBCATEGORY_SLUGS) {
      const row = bySlug.get(slug);
      assert(row, `missing ebook subcategory ${slug}`);
      assertEqual(row.parent_id, ebooksRootId, `${slug} parent`);
      assertEqual(row.is_active, true, `${slug} active`);
    }
  });

  await test("seed products: published products visible via products_public with subcategory + root; one featured offer", async () => {
    const publicRows = await ok(
      "anon products_public",
      anon
        .from("products_public")
        .select(
          "id, slug, price_usd, compare_at_price_usd, is_featured_offer, subcategory_slug, root_category_slug, subcategory_name, root_category_name",
        ),
    );
    assert(Array.isArray(publicRows), "products_public returned no rows");
    const bundle = publicRows.find(
      (row: { slug: string }) => row.slug === "digital-business-starter-bundle",
    );
    assert(bundle, "seed featured offer bundle missing from products_public");
    assertEqual(bundle.is_featured_offer, true, "bundle is_featured_offer");
    assertEqual(Number(bundle.price_usd), 79, "bundle price");
    assertEqual(Number(bundle.compare_at_price_usd), 149, "bundle compare-at price");
    assertEqual(bundle.subcategory_slug, "other-digital-resources", "bundle subcategory");
    assertEqual(bundle.root_category_slug, "digital-assets", "bundle root");
    assertEqual(bundle.root_category_name, "Digital Assets", "bundle root name");

    const featured = publicRows.filter(
      (row: { is_featured_offer: boolean }) => row.is_featured_offer,
    );
    assertEqual(featured.length, 1, "published featured offer count in products_public");

    const ebooksRows = publicRows.filter(
      (row: { root_category_slug: string }) => row.root_category_slug === "ebooks",
    );
    assert(ebooksRows.length >= 2, "seed ebook products should be publicly visible");

    const course = publicRows.find(
      (row: { slug: string }) => row.slug === "practical-ai-for-small-teams",
    );
    assert(course, "seed course missing");
    assertEqual(course.subcategory_slug, "courses", "course subcategory");
    assertEqual(course.root_category_slug, "digital-assets", "course root must be Digital Assets");
  });

  await test("categories are publicly readable (anon + customer) and the two roots are immutable seeds", async () => {
    const anonRows = await ok(
      "anon categories select",
      anon.from("categories").select("id, slug").limit(200),
    );
    assert(Array.isArray(anonRows) && anonRows.length >= 24, "anon should read all seeded categories");
    const customerRows = await ok(
      "customer categories select",
      userA.client.from("categories").select("id, slug").limit(200),
    );
    assert(Array.isArray(customerRows) && customerRows.length >= 2, "customer should read categories");
  });

  // ── Temporary fixtures for visibility/guard tests ─────────────────────────
  const activeCategory = await createCategory({
    parent_id: digitalRootId,
    name: `RLS Test Active ${suffix}`,
    slug: `${PREFIX}cat-active-${suffix}`,
    description: "RLS test category",
    sort_order: 900,
    is_active: true,
  });

  const inactiveCategory = await createCategory({
    parent_id: digitalRootId,
    name: `RLS Test Inactive ${suffix}`,
    slug: `${PREFIX}cat-inactive-${suffix}`,
    description: "RLS test inactive category",
    sort_order: 901,
    is_active: false,
  });

  const productBase = {
    category_id: activeCategory.id,
    tagline: "RLS test product tagline",
    description: "RLS test description",
    price_usd: 10,
    compare_at_price_usd: null,
    is_featured_offer: false,
    status: "published",
  };

  const activePublished = await createProduct({
    ...productBase,
    title: "RLS Test Active Published",
    slug: `${PREFIX}prod-active-pub-${suffix}`,
  });
  const activeDraft = await createProduct({
    ...productBase,
    title: "RLS Test Active Draft",
    slug: `${PREFIX}prod-active-draft-${suffix}`,
    status: "draft",
  });
  const activeArchived = await createProduct({
    ...productBase,
    title: "RLS Test Active Archived",
    slug: `${PREFIX}prod-active-archived-${suffix}`,
    status: "archived",
  });
  const inactivePublished = await createProduct({
    ...productBase,
    category_id: inactiveCategory.id,
    title: "RLS Test Inactive Published",
    slug: `${PREFIX}prod-inactive-pub-${suffix}`,
  });
  const featuredDraft = await createProduct({
    ...productBase,
    title: "RLS Test Featured Draft",
    slug: `${PREFIX}prod-featured-draft-${suffix}`,
    is_featured_offer: true,
    status: "draft",
  });
  const tempProductIds = [
    activePublished.id,
    activeDraft.id,
    activeArchived.id,
    inactivePublished.id,
    featuredDraft.id,
  ];

  // ── Products visibility / RLS ─────────────────────────────────────────────
  await test("RLS products: anon sees only published products in active subcategories", async () => {
    const rows = await ok(
      "anon products select",
      anon.from("products").select("id, slug").in("id", tempProductIds),
    );
    const ids = rows.map((row: { id: string }) => row.id);
    assertEqual(ids.length, 1, "visible temp product count");
    assertEqual(ids[0], activePublished.id, "only the published active-subcategory product is visible");

    const publicRows = await ok(
      "anon products_public select",
      anon.from("products_public").select("id").in("id", tempProductIds),
    );
    assertEqual(publicRows.length, 1, "products_public visible temp product count");
    assertEqual(publicRows[0].id, activePublished.id, "products_public only exposes the visible product");
  });

  await test("RLS products: authenticated customer has the same visibility", async () => {
    const rows = await ok(
      "customer products select",
      userA.client.from("products").select("id").in("id", tempProductIds),
    );
    assertEqual(rows.length, 1, "customer visible temp product count");
    assertEqual(rows[0].id, activePublished.id, "customer sees only the visible product");
  });

  await test("products_public exposes subcategory + root category in one row", async () => {
    const row = await ok(
      "anon products_public single",
      anon
        .from("products_public")
        .select(
          "id, subcategory_id, subcategory_name, subcategory_slug, root_category_id, root_category_name, root_category_slug",
        )
        .eq("id", activePublished.id)
        .single(),
    );
    assertEqual(row.subcategory_id, activeCategory.id, "subcategory_id");
    assertEqual(row.subcategory_slug, activeCategory.slug, "subcategory_slug");
    assertEqual(row.root_category_id, digitalRootId, "root_category_id");
    assertEqual(row.root_category_slug, "digital-assets", "root_category_slug");
    assertEqual(row.root_category_name, "Digital Assets", "root_category_name");
  });

  await test("inactive subcategory hides its products everywhere; reactivation restores them (category_id kept)", async () => {
    const anonProductsBefore = await ok(
      "anon products (reactivated category)",
      anon.from("products").select("id").eq("id", activePublished.id),
    );
    assertEqual(anonProductsBefore.length, 1, "active product should be visible before deactivation");

    await ok(
      "deactivate category",
      service.from("categories").update({ is_active: false }).eq("id", activeCategory.id).select("id").single(),
    );

    const hidden = await ok(
      "anon products after deactivate",
      anon.from("products").select("id").in("id", tempProductIds),
    );
    assertEqual(hidden.length, 0, "no temp products should be visible while subcategory inactive");
    const hiddenPublic = await ok(
      "anon products_public after deactivate",
      anon.from("products_public").select("id").in("id", tempProductIds),
    );
    assertEqual(hiddenPublic.length, 0, "products_public should hide products in inactive subcategory");

    // Categories stay publicly readable so joins never lose their category.
    const categoryRow = await ok(
      "anon category after deactivate",
      anon.from("categories").select("id, is_active").eq("id", activeCategory.id).single(),
    );
    assertEqual(categoryRow.is_active, false, "inactive category still readable with is_active=false");

    // The product row still exists and keeps its category_id (nothing deleted/reassigned).
    const kept = await ok(
      "service product still assigned",
      service.from("products").select("id, category_id, status").eq("id", activePublished.id).single(),
    );
    assertEqual(kept.category_id, activeCategory.id, "product keeps category_id after deactivation");

    await ok(
      "reactivate category",
      service.from("categories").update({ is_active: true }).eq("id", activeCategory.id).select("id").single(),
    );

    const restored = await ok(
      "anon products after reactivate",
      anon.from("products").select("id").eq("id", activePublished.id),
    );
    assertEqual(restored.length, 1, "product visible again after reactivation");
    const restoredPublic = await ok(
      "anon products_public after reactivate",
      anon.from("products_public").select("id").eq("id", activePublished.id),
    );
    assertEqual(restoredPublic.length, 1, "products_public shows product again after reactivation");
  });

  await test("RLS products: anon and customers cannot write products/categories/payment_methods", async () => {
    const newProduct = {
      ...productBase,
      title: "RLS Test Inserted",
      slug: `${PREFIX}prod-inserted-${suffix}`,
      category_id: activeCategory.id,
    };
    await expectBlocked("anon product insert", anon.from("products").insert(newProduct));
    await expectBlocked("customer product insert", userA.client.from("products").insert(newProduct));
    await expectBlocked(
      "anon product update",
      anon.from("products").update({ title: "Hacked" }).eq("id", activePublished.id),
    );
    await expectBlocked(
      "customer product update",
      userA.client.from("products").update({ title: "Hacked" }).eq("id", activePublished.id),
    );
    await expectBlocked(
      "anon product delete",
      anon.from("products").delete().eq("id", activePublished.id),
    );
    await expectBlocked(
      "customer product delete",
      userA.client.from("products").delete().eq("id", activePublished.id),
    );
    const unchanged = await ok(
      "verify product title unchanged",
      service.from("products").select("title").eq("id", activePublished.id).single(),
    );
    assertEqual(unchanged.title, activePublished.title, "product title must not change");

    await expectBlocked(
      "anon category insert",
      anon.from("categories").insert({
        parent_id: digitalRootId,
        name: `RLS Test Hack ${suffix}`,
        slug: `${PREFIX}cat-hack-${suffix}`,
      }),
    );
    await expectBlocked(
      "customer category update",
      userA.client.from("categories").update({ name: "Hacked" }).eq("id", activeCategory.id),
    );
    await expectBlocked(
      "customer category delete",
      userA.client.from("categories").delete().eq("id", activeCategory.id),
    );
    await expectBlocked(
      "anon payment method insert",
      anon.from("payment_methods").insert({
        name: "RLS Test Hack PM",
        instructions: "Hack",
      }),
    );
    const categoryStill = await ok(
      "verify category unchanged",
      service.from("categories").select("name, is_active").eq("id", activeCategory.id).single(),
    );
    assertEqual(categoryStill.name, activeCategory.name, "category name must not change");
    assertEqual(categoryStill.is_active, true, "category must remain active");
  });

  // ── Category guards + product category guard ──────────────────────────────
  await test("categories_guard: blocks depth > 2, promotion, root edits/re-parent/delete/deactivation", async () => {
    const depthError = await expectError(
      "insert depth-3 category",
      service.from("categories").insert({
        parent_id: activeCategory.id,
        name: `RLS Test Depth3 ${suffix}`,
        slug: `${PREFIX}cat-depth3-${suffix}`,
      }),
    );
    assert(/maximum category depth is 2/.test(depthError.message), `depth error message: ${depthError.message}`);

    const promoteError = await expectError(
      "promote subcategory to root",
      service.from("categories").update({ parent_id: null }).eq("id", activeCategory.id),
    );
    assert(/cannot be promoted to a root/.test(promoteError.message), `promote error message: ${promoteError.message}`);

    const renameError = await expectError(
      "rename root",
      service.from("categories").update({ name: "Renamed Root" }).eq("id", digitalRootId),
    );
    assert(/root categories are fixed/.test(renameError.message), `rename error message: ${renameError.message}`);

    const reslugError = await expectError(
      "re-slug root",
      service.from("categories").update({ slug: "renamed-root" }).eq("id", ebooksRootId),
    );
    assert(/root categories are fixed/.test(reslugError.message), `reslug error message: ${reslugError.message}`);

    const reparentError = await expectError(
      "re-parent root",
      service.from("categories").update({ parent_id: ebooksRootId }).eq("id", digitalRootId),
    );
    assert(/root categories are fixed/.test(reparentError.message), `reparent error message: ${reparentError.message}`);

    const deactivateRootError = await expectError(
      "deactivate root",
      service.from("categories").update({ is_active: false }).eq("id", digitalRootId),
    );
    assert(
      deactivateRootError.code === "23514" || /categories_roots_stay_active/.test(deactivateRootError.message),
      `root deactivate error: ${deactivateRootError.message}`,
    );

    const deleteRootError = await expectError(
      "delete root",
      service.from("categories").delete().eq("id", digitalRootId),
    );
    assert(/root categories cannot be deleted/.test(deleteRootError.message), `root delete error: ${deleteRootError.message}`);

    const dupNameError = await expectError(
      "duplicate subcategory name under root",
      service.from("categories").insert({
        parent_id: digitalRootId,
        name: activeCategory.name,
        slug: `${PREFIX}cat-dupname-${suffix}`,
      }),
    );
    assertEqual(dupNameError.code, "23505", "duplicate name error code");

    const dupSlugError = await expectError(
      "duplicate category slug",
      service.from("categories").insert({
        parent_id: digitalRootId,
        name: `RLS Test Dupslug ${suffix}`,
        slug: activeCategory.slug,
      }),
    );
    assertEqual(dupSlugError.code, "23505", "duplicate slug error code");

    const restrictError = await expectError(
      "delete category referenced by products",
      service.from("categories").delete().eq("id", activeCategory.id),
    );
    assertEqual(restrictError.code, "23503", "on delete restrict error code");
  });

  await test("products_category_guard: rejects root category_id on insert and update", async () => {
    const insertError = await expectError(
      "insert product assigned to root",
      service.from("products").insert({
        ...productBase,
        title: "RLS Test Root Product",
        slug: `${PREFIX}prod-root-${suffix}`,
        category_id: digitalRootId,
      }),
    );
    assert(
      /products must belong to a subcategory/.test(insertError.message),
      `product root insert error: ${insertError.message}`,
    );

    const updateError = await expectError(
      "update product category to root",
      service.from("products").update({ category_id: ebooksRootId }).eq("id", activeDraft.id),
    );
    assert(
      /products must belong to a subcategory/.test(updateError.message),
      `product root update error: ${updateError.message}`,
    );

    const missingCategoryId = "00000000-0000-4000-8000-0000000000ff";
    const missingError = await expectError(
      "insert product with missing category",
      service.from("products").insert({
        ...productBase,
        title: "RLS Test Missing Category",
        slug: `${PREFIX}prod-missing-${suffix}`,
        category_id: missingCategoryId,
      }),
    );
    assert(
      /does not exist|foreign key/.test(missingError.message),
      `missing category error: ${missingError.message}`,
    );

    const unchanged = await ok(
      "verify draft category unchanged",
      service.from("products").select("category_id").eq("id", activeDraft.id).single(),
    );
    assertEqual(unchanged.category_id, activeCategory.id, "draft product category_id unchanged");
  });

  // ── Featured offer uniqueness + compare-at constraint ─────────────────────
  await test("featured offer: partial unique index allows one published offer; draft featured allowed", async () => {
    const duplicateError = await expectError(
      "insert second published featured offer",
      service.from("products").insert({
        ...productBase,
        title: "RLS Test Second Offer",
        slug: `${PREFIX}prod-offer-pub-${suffix}`,
        is_featured_offer: true,
        status: "published",
      }),
    );
    assertEqual(duplicateError.code, "23505", "second published offer error code");

    const publishDraftError = await expectError(
      "publish draft featured offer while seed offer is published",
      service.from("products").update({ status: "published" }).eq("id", featuredDraft.id),
    );
    assertEqual(publishDraftError.code, "23505", "publishing second offer error code");

    const stillDraft = await ok(
      "verify featured draft status",
      service.from("products").select("status").eq("id", featuredDraft.id).single(),
    );
    assertEqual(stillDraft.status, "draft", "featured draft must remain a draft");

    const offers = await ok(
      "published featured offers",
      service.from("products").select("id").eq("is_featured_offer", true).eq("status", "published"),
    );
    assertEqual(offers.length, 1, "at most one published featured offer");

    const compareError = await expectError(
      "compare-at <= price",
      service.from("products").insert({
        ...productBase,
        title: "RLS Test Bad Compare At",
        slug: `${PREFIX}prod-bad-compare-${suffix}`,
        price_usd: 50,
        compare_at_price_usd: 50,
        status: "draft",
      }),
    );
    assertEqual(compareError.code, "23514", "compare-at check constraint code");
  });

  // ── Payment methods ───────────────────────────────────────────────────────
  const activePm = await createPaymentMethod({
    name: `RLS Test Active PM ${suffix}`,
    instructions: "Test instructions",
    sort_order: 900,
    active: true,
  });
  const inactivePm = await createPaymentMethod({
    name: `RLS Test Inactive PM ${suffix}`,
    instructions: "Test instructions",
    sort_order: 901,
    active: false,
  });

  await test("RLS payment_methods: public read of active rows only; clients cannot write", async () => {
    const anonRows = await ok(
      "anon payment_methods",
      anon.from("payment_methods").select("id").in("id", [activePm.id, inactivePm.id]),
    );
    assertEqual(anonRows.length, 1, "anon should see only the active temp payment method");
    assertEqual(anonRows[0].id, activePm.id, "active payment method visible");

    const customerRows = await ok(
      "customer payment_methods",
      userA.client.from("payment_methods").select("id").in("id", [activePm.id, inactivePm.id]),
    );
    assertEqual(customerRows.length, 1, "customer should see only the active temp payment method");

    await expectBlocked(
      "customer payment method update",
      userA.client.from("payment_methods").update({ active: false }).eq("id", activePm.id),
    );
    await expectBlocked(
      "anon payment method delete",
      anon.from("payment_methods").delete().eq("id", activePm.id),
    );
    const pmStill = await ok(
      "verify pm unchanged",
      service.from("payment_methods").select("active").eq("id", activePm.id).single(),
    );
    assertEqual(pmStill.active, true, "payment method active flag unchanged");
  });

  // ── Orders RLS + duplicate transaction uniqueness ─────────────────────────
  let orderId = "";
  await test("orders RLS: service creates orders; customers read own rows only and cannot write; anon denied", async () => {
    const txn = `${PREFIX}txn-${suffix}`;
    const order = await ok(
      "service insert order",
      service
        .from("orders")
        .insert({
          user_id: userA.id,
          product_id: activePublished.id,
          product_title: activePublished.title,
          payment_method_id: activePm.id,
          payment_method_name: activePm.name,
          amount_usd: 10,
          full_name: "RLS Test A",
          email: userA.email,
          phone: "+10000000000",
          transaction_id: txn,
          status: "pending",
        })
        .select("id, order_no, status, amount_usd")
        .single(),
    );
    orderId = order.id;
    created.orderIds.add(order.id);

    assert(/^DGA-\d{4}-\d{5,}$/.test(order.order_no), `unexpected order_no format: ${order.order_no}`);
    assertEqual(order.status, "pending", "inserted order status");
    assertEqual(Number(order.amount_usd), 10, "order amount snapshot");

    // Duplicate (payment_method_id, transaction_id) while pending/approved blocked.
    const dupError = await expectError(
      "duplicate transaction insert",
      service.from("orders").insert({
        user_id: userB.id,
        product_id: activePublished.id,
        product_title: activePublished.title,
        payment_method_id: activePm.id,
        payment_method_name: activePm.name,
        amount_usd: 10,
        full_name: "RLS Test B",
        email: userB.email,
        phone: "+10000000001",
        transaction_id: txn,
        status: "pending",
      }),
    );
    assertEqual(dupError.code, "23505", "duplicate txn error code");

    const ownRows = await ok(
      "customer own orders select",
      userA.client.from("orders").select("id, user_id, status, amount_usd").eq("id", order.id),
    );
    assertEqual(ownRows.length, 1, "userA should see own order");
    const allVisibleToA = await ok(
      "customer orders select all",
      userA.client.from("orders").select("id, user_id"),
    );
    for (const row of allVisibleToA) {
      assertEqual(row.user_id, userA.id, "customer RLS must only return own orders");
    }

    const bSeesNothing = await ok(
      "userB cannot see userA order",
      userB.client.from("orders").select("id").eq("id", order.id),
    );
    assertEqual(bSeesNothing.length, 0, "userB must not see userA's order");

    await expectBlocked("anon orders select", anon.from("orders").select("id").limit(1));
    await expectBlocked(
      "customer order update",
      userA.client.from("orders").update({ status: "approved" }).eq("id", order.id),
    );
    await expectBlocked(
      "customer order delete",
      userA.client.from("orders").delete().eq("id", order.id),
    );
    await expectBlocked(
      "customer order insert",
      userA.client.from("orders").insert({
        user_id: userA.id,
        product_id: activePublished.id,
        product_title: activePublished.title,
        amount_usd: 1,
        full_name: "RLS Test A",
        email: userA.email,
        phone: "+10000000000",
        status: "pending",
      }),
    );
    await expectBlocked(
      "anon order delete",
      anon.from("orders").delete().eq("id", order.id),
    );

    const orderStill = await ok(
      "verify order unchanged",
      service.from("orders").select("status, amount_usd").eq("id", order.id).single(),
    );
    assertEqual(orderStill.status, "pending", "order status must remain pending");
    assertEqual(Number(orderStill.amount_usd), 10, "order amount must remain unchanged");
  });

  // ── Profiles RLS + signup trigger ─────────────────────────────────────────
  await test("signup trigger creates profiles; users read/update own row only with limited columns", async () => {
    const profileA = await ok(
      "service profile A",
      service.from("profiles").select("id, email, full_name").eq("id", userA.id).single(),
    );
    assertEqual(profileA.email, userA.email, "profile email from auth user");
    assertEqual(profileA.full_name, "RLS Test A", "profile full_name from raw_user_meta_data");

    const visible = await ok(
      "customer profiles select",
      userA.client.from("profiles").select("id, email"),
    );
    assert(visible.length >= 1, "userA should see own profile");
    for (const row of visible) {
      assertEqual(row.id, userA.id, "RLS profiles must only return own row");
    }

    const updated = await ok(
      "customer update own profile",
      userA.client
        .from("profiles")
        .update({ full_name: `Updated ${suffix}` })
        .eq("id", userA.id)
        .select("id, full_name"),
    );
    assertEqual(updated.length, 1, "own profile update should return one row");
    assertEqual(updated[0].full_name, `Updated ${suffix}`, "own profile updated");

    const updateOther = await userA.client
      .from("profiles")
      .update({ full_name: "Hacked" })
      .eq("id", userB.id)
      .select("id");
    assert(
      updateOther.error !== null || (updateOther.data?.length ?? 0) === 0,
      "updating another user's profile must be blocked",
    );
    const profileB = await ok(
      "service profile B",
      service.from("profiles").select("full_name, email").eq("id", userB.id).single(),
    );
    assertEqual(profileB.full_name, "RLS Test B", "userB profile must be unchanged");

    const emailChange = await userA.client
      .from("profiles")
      .update({ email: "changed@example.test" })
      .eq("id", userA.id);
    assert(emailChange.error, "customers must not update profiles.email (column privilege)");

    await expectBlocked(
      "customer profile insert",
      userA.client.from("profiles").insert({ id: userA.id, email: "x@example.test" }),
    );
    await expectBlocked(
      "customer delete userB profile",
      userA.client.from("profiles").delete().eq("id", userB.id),
    );
    await expectBlocked("anon profiles select", anon.from("profiles").select("id").limit(1));

    const profileBAfter = await ok(
      "service profile B after",
      service.from("profiles").select("id").eq("id", userB.id).single(),
    );
    assertEqual(profileBAfter.id, userB.id, "userB profile still exists");
  });

  // ── OTP codes + rate limits ───────────────────────────────────────────────
  await test("otp_codes and rate_limits: no client access; rate_limit_hit is atomic and service-role only", async () => {
    const otp = await ok(
      "service insert otp",
      service
        .from("otp_codes")
        .insert({
          email: userA.email,
          order_id: orderId,
          code_hash: `test-hash-${suffix}`,
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single(),
    );
    assert(otp.id, "service should insert otp_codes");

    await expectBlocked("anon otp_codes select", anon.from("otp_codes").select("id").limit(1));
    await expectBlocked(
      "customer otp_codes select",
      userA.client.from("otp_codes").select("id").limit(1),
    );
    await expectBlocked(
      "customer otp_codes update",
      userA.client.from("otp_codes").update({ attempts: 0 }).eq("order_id", orderId),
    );
    await expectBlocked(
      "anon rate_limits select",
      anon.from("rate_limits").select("bucket").limit(1),
    );
    await expectBlocked(
      "customer rate_limits insert",
      userA.client.from("rate_limits").insert({ bucket: `${PREFIX}rl-${suffix}`, window_start: new Date().toISOString(), count: 1 }),
    );

    const bucket = `${PREFIX}rate-${suffix}`;
    const rpcArgs = { p_bucket: bucket, p_window_seconds: 60, p_limit: 2 };

    await expectBlocked("anon rate_limit_hit rpc", anon.rpc("rate_limit_hit", rpcArgs));
    await expectBlocked("customer rate_limit_hit rpc", userA.client.rpc("rate_limit_hit", rpcArgs));

    const first = await ok("service rpc #1", service.rpc("rate_limit_hit", rpcArgs));
    const second = await ok("service rpc #2", service.rpc("rate_limit_hit", rpcArgs));
    const third = await ok("service rpc #3", service.rpc("rate_limit_hit", rpcArgs));
    assert(Array.isArray(first) && first.length === 1, "rate_limit_hit should return one row");
    assertEqual(first[0].allowed, true, "1st call allowed");
    assertEqual(Number(first[0].remaining), 1, "1st call remaining");
    assertEqual(second[0].allowed, true, "2nd call allowed");
    assertEqual(Number(second[0].remaining), 0, "2nd call remaining");
    assertEqual(third[0].allowed, false, "3rd call blocked");
    assertEqual(Number(third[0].remaining), 0, "3rd call remaining");

    const counter = await ok(
      "verify rate_limits counter",
      service.from("rate_limits").select("count").eq("bucket", bucket),
    );
    assertEqual(counter.length, 1, "one rate_limits window row");
    assertEqual(Number(counter[0].count), 3, "atomic counter incremented three times");

    await service.from("rate_limits").delete().eq("bucket", bucket);
  });

  // ── Checkout errata (0006): pre-created orders + service-role helper RPCs ──
  await test("0006: pre-created awaiting orders allow null customer fields; submitted orders require them; helper RPCs are service-role only", async () => {
    // A pre-created checkout order is valid with nullable customer/account columns.
    const awaiting = await ok(
      "service insert awaiting_payment order",
      service
        .from("orders")
        .insert({
          product_id: activePublished.id,
          product_title: activePublished.title,
          amount_usd: 25,
        })
        .select("id, order_no, status, user_id, full_name, email, phone, delivery_email_attempts")
        .single(),
    );
    created.orderIds.add(awaiting.id);
    assertEqual(awaiting.status, "awaiting_payment", "default status is awaiting_payment");
    assertEqual(awaiting.user_id, null, "user_id nullable before submit");
    assertEqual(awaiting.full_name, null, "full_name nullable before submit");
    assertEqual(awaiting.email, null, "email nullable before submit");
    assertEqual(awaiting.phone, null, "phone nullable before submit");
    assertEqual(Number(awaiting.delivery_email_attempts), 0, "delivery_email_attempts defaults to 0");

    // Moving to any non-awaiting status without customer + account fails the check.
    const missing = await expectError(
      "submitted order without customer fields",
      service.from("orders").update({ status: "pending" }).eq("id", awaiting.id),
    );
    assertEqual(missing.code, "23514", "orders_submitted_required violation code");
    const stillAwaiting = await ok(
      "order still awaiting",
      service.from("orders").select("status").eq("id", awaiting.id).single(),
    );
    assertEqual(stillAwaiting.status, "awaiting_payment", "status unchanged after check failure");

    // Admin role block lookup (app_metadata.role = 'admin').
    const adminEmail = `${PREFIX}${suffix}-admin-role@example.test`;
    const adminCreated = await service.auth.admin.createUser({
      email: adminEmail,
      password: `RlsAdmin!${suffix}`,
      email_confirm: true,
      app_metadata: { role: "admin" },
    });
    if (adminCreated.error || !adminCreated.data.user) {
      throw new Error(`create admin user: ${adminCreated.error?.message ?? "no user"}`);
    }
    created.userIds.add(adminCreated.data.user.id);

    const blockedAdmin = await ok(
      "service admin_email_blocked admin",
      service.rpc("admin_email_blocked", { p_email: adminEmail.toUpperCase() }),
    );
    assertEqual(blockedAdmin, true, "admin role email is blocked case-insensitively");
    const notBlocked = await ok(
      "service admin_email_blocked customer",
      service.rpc("admin_email_blocked", { p_email: userA.email }),
    );
    assertEqual(notBlocked, false, "regular customer email is not blocked");

    const foundId = await ok(
      "service auth_user_id_by_email",
      service.rpc("auth_user_id_by_email", { p_email: userA.email.toUpperCase() }),
    );
    assertEqual(foundId, userA.id, "existing account id looked up case-insensitively");
    const missingLookup = await service.rpc("auth_user_id_by_email", {
      p_email: `${PREFIX}${suffix}-nobody@example.test`,
    });
    assert(!missingLookup.error, `auth_user_id_by_email unknown: ${missingLookup.error?.message ?? ""}`);
    assertEqual(missingLookup.data, null, "unknown email returns null");

    // Atomic OTP claim: increments only while attempts < 5.
    const otpEmail = userA.email;
    const codeHash = `hash-${suffix}`;
    await ok(
      "service insert otp for claim test",
      service
        .from("otp_codes")
        .insert({
          email: otpEmail,
          order_id: awaiting.id,
          code_hash: codeHash,
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single(),
    );

    for (let i = 1; i <= 5; i += 1) {
      const claim = await service.rpc("otp_claim_attempt", {
        p_order_id: awaiting.id,
        p_email: otpEmail.toUpperCase(),
      });
      assert(!claim.error, `otp_claim_attempt ${i}: ${claim.error?.message ?? ""}`);
      const rows = (claim.data ?? []) as Array<{ attempts: number; code_hash: string; expires_at: string }>;
      assertEqual(rows.length, 1, `claim ${i} returns one row`);
      assertEqual(Number(rows[0].attempts), i, `claim ${i} post-increment attempts`);
      assertEqual(rows[0].code_hash, codeHash, `claim ${i} returns code_hash`);
    }
    const capped = await service.rpc("otp_claim_attempt", {
      p_order_id: awaiting.id,
      p_email: otpEmail,
    });
    assert(!capped.error, `otp_claim_attempt capped: ${capped.error?.message ?? ""}`);
    assertEqual((capped.data ?? []).length, 0, "6th claim returns zero rows at 5 attempts");
    const wrongEmail = await service.rpc("otp_claim_attempt", {
      p_order_id: awaiting.id,
      p_email: `${PREFIX}${suffix}-wrong@example.test`,
    });
    assert(!wrongEmail.error, "otp_claim_attempt wrong email query");
    assertEqual((wrongEmail.data ?? []).length, 0, "claim bound to email");

    const otpRow = await ok(
      "otp attempts capped in table",
      service.from("otp_codes").select("attempts").eq("order_id", awaiting.id).single(),
    );
    assertEqual(Number(otpRow.attempts), 5, "attempts capped at 5 in storage");

    // Helper RPCs are revoked from anon + authenticated clients.
    await expectBlocked(
      "anon admin_email_blocked rpc",
      anon.rpc("admin_email_blocked", { p_email: userA.email }),
    );
    await expectBlocked(
      "customer admin_email_blocked rpc",
      userA.client.rpc("admin_email_blocked", { p_email: userA.email }),
    );
    await expectBlocked(
      "anon auth_user_id_by_email rpc",
      anon.rpc("auth_user_id_by_email", { p_email: userA.email }),
    );
    await expectBlocked(
      "customer auth_user_id_by_email rpc",
      userA.client.rpc("auth_user_id_by_email", { p_email: userA.email }),
    );
    await expectBlocked(
      "anon otp_claim_attempt rpc",
      anon.rpc("otp_claim_attempt", { p_order_id: awaiting.id, p_email: userA.email }),
    );
    await expectBlocked(
      "customer otp_claim_attempt rpc",
      userA.client.rpc("otp_claim_attempt", { p_order_id: awaiting.id, p_email: userA.email }),
    );
  });

  // ── Storage buckets / limits / private vs public ──────────────────────────
  await test("storage: four buckets with limits (payment-proofs 5 MB + image MIME types, products 50 MB)", async () => {
    const proofBucket = await ok("get payment-proofs bucket", service.storage.getBucket("payment-proofs"));
    assertEqual(proofBucket.public, false, "payment-proofs private");
    assertEqual(Number(proofBucket.file_size_limit), 5242880, "payment-proofs 5 MB limit");
    const mimeTypes = proofBucket.allowed_mime_types ?? [];
    for (const mime of ["image/jpeg", "image/png", "image/webp"]) {
      assert(mimeTypes.includes(mime), `payment-proofs allowed_mime_types missing ${mime}`);
    }

    const productsBucket = await ok("get products bucket", service.storage.getBucket("products"));
    assertEqual(productsBucket.public, false, "products private");
    assertEqual(Number(productsBucket.file_size_limit), 52428800, "products 50 MB limit");

    const imagesBucket = await ok("get product-images bucket", service.storage.getBucket("product-images"));
    assertEqual(imagesBucket.public, true, "product-images public");

    const logosBucket = await ok("get payment-logos bucket", service.storage.getBucket("payment-logos"));
    assertEqual(logosBucket.public, true, "payment-logos public");
  });

  await test("storage: private bucket objects are unreadable by clients and readable via service role", async () => {
    const proofPath = `${PREFIX}${suffix}-proof.png`;
    trackObject("payment-proofs", proofPath);
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    await ok(
      "service upload proof",
      service.storage.from("payment-proofs").upload(proofPath, pngBytes, {
        contentType: "image/png",
        upsert: true,
      }),
    );

    await expectError(
      "anon download private proof",
      anon.storage.from("payment-proofs").download(proofPath),
    );
    await expectError(
      "customer download private proof",
      userA.client.storage.from("payment-proofs").download(proofPath),
    );
    const serviceBlob = await ok(
      "service download proof",
      service.storage.from("payment-proofs").download(proofPath),
    );
    assert(serviceBlob.size === pngBytes.length, "service role can download the proof object");

    const productFilePath = `${PREFIX}${suffix}-deliverable.pdf`;
    trackObject("products", productFilePath);
    await ok(
      "service upload product file",
      service.storage.from("products").upload(productFilePath, Buffer.from("%PDF-1.4 RLS test"), {
        contentType: "application/pdf",
        upsert: true,
      }),
    );
    await expectError(
      "anon download private product file",
      anon.storage.from("products").download(productFilePath),
    );
    await expectError(
      "customer download private product file",
      userA.client.storage.from("products").download(productFilePath),
    );
    const productBlob = await ok(
      "service download product file",
      service.storage.from("products").download(productFilePath),
    );
    assert(productBlob.size > 0, "service role can download the product file");
  });

  await test("storage: public buckets are readable by anon; clients cannot upload to any bucket", async () => {
    const imagePath = `${PREFIX}${suffix}-cover.webp`;
    trackObject("product-images", imagePath);
    await ok(
      "service upload public image",
      service.storage.from("product-images").upload(imagePath, Buffer.from("RIFF....WEBP"), {
        contentType: "image/webp",
        upsert: true,
      }),
    );
    const imageBlob = await ok(
      "anon download public image",
      anon.storage.from("product-images").download(imagePath),
    );
    assert(imageBlob.size > 0, "anon can read product-images");

    const logoPath = `${PREFIX}${suffix}-logo.png`;
    trackObject("payment-logos", logoPath);
    await ok(
      "service upload public logo",
      service.storage.from("payment-logos").upload(logoPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        contentType: "image/png",
        upsert: true,
      }),
    );
    const logoBlob = await ok(
      "anon download public logo",
      anon.storage.from("payment-logos").download(logoPath),
    );
    assert(logoBlob.size > 0, "anon can read payment-logos");

    const anonUploadPath = `${PREFIX}${suffix}-anon-upload.webp`;
    trackObject("product-images", anonUploadPath);
    await expectError(
      "anon upload to public bucket",
      anon.storage.from("product-images").upload(anonUploadPath, Buffer.from("x"), {
        contentType: "image/webp",
      }),
    );
    await expectError(
      "customer upload to private bucket",
      userA.client.storage.from("payment-proofs").upload(`${PREFIX}${suffix}-upload.png`, Buffer.from("x"), {
        contentType: "image/png",
      }),
    );
  });

  await test("storage: payment-proofs bucket rejects >5 MB, accepts 5 MB, and enforces image MIME types", async () => {
    const badMimePath = `${PREFIX}${suffix}-bad.txt`;
    trackObject("payment-proofs", badMimePath);
    const mimeError = await expectError(
      "upload text/plain to payment-proofs",
      service.storage.from("payment-proofs").upload(badMimePath, Buffer.from("not an image"), {
        contentType: "text/plain",
      }),
    );
    assert(/mime type/i.test(mimeError.message), `expected MIME type error, got: ${mimeError.message}`);

    const overPath = `${PREFIX}${suffix}-over.png`;
    trackObject("payment-proofs", overPath);
    const overError = await expectError(
      "upload 5 MB + 1 byte to payment-proofs",
      service.storage.from("payment-proofs").upload(overPath, Buffer.alloc(5 * 1024 * 1024 + 1, 1), {
        contentType: "image/png",
      }),
    );
    assert(overError.message.length > 0, "oversized upload must return an error");

    const exactPath = `${PREFIX}${suffix}-exact.png`;
    trackObject("payment-proofs", exactPath);
    await ok(
      "upload exactly 5 MB to payment-proofs",
      service.storage.from("payment-proofs").upload(exactPath, Buffer.alloc(5 * 1024 * 1024, 1), {
        contentType: "image/png",
      }),
    );
  });

  // ── M6 acceptance (T6.10): AC-11/12/13/16/17f/17g ─────────────────────────

  /** Field errors of a failed core result ({} when the core rejected nothing). */
  const fieldsOf = (
    result: { ok: boolean; fieldErrors?: Record<string, string> },
  ): Record<string, string> => (result.ok ? {} : (result.fieldErrors ?? {}));

  /** Fresh pending order with its own transaction id (tracked for cleanup). */
  const insertPendingOrder = async (txn: string, user: TestUser): Promise<string> => {
    const row = await ok(
      "service insert pending order",
      service
        .from("orders")
        .insert({
          user_id: user.id,
          product_id: activePublished.id,
          product_title: activePublished.title,
          payment_method_id: activePm.id,
          payment_method_name: activePm.name,
          amount_usd: 10,
          full_name: "RLS Test",
          email: user.email,
          phone: "+10000000000",
          transaction_id: txn,
          status: "pending",
        })
        .select("id")
        .single(),
    );
    created.orderIds.add(row.id as string);
    return row.id as string;
  };

  await test("AC-16 featured offer: admin_save_product swaps offers in one transaction", async () => {
    const offers = await ok(
      "select current published featured offer",
      service
        .from("products")
        .select(
          "id, title, slug, tagline, description, price_usd, compare_at_price_usd, category_id, status, cover_image_path, file_path, file_name, file_size_bytes, sort_order",
        )
        .eq("is_featured_offer", true)
        .eq("status", "published"),
    );
    assertEqual(offers.length, 1, "exactly one published featured offer before the test");
    const seedOffer = offers[0];

    const rpcBase = {
      p_category_id: activeCategory.id,
      p_title: "RLS Test RPC Offer",
      p_tagline: "RLS test tagline",
      p_description: null,
      p_price_usd: 25,
      p_compare_at_price_usd: null,
      p_is_featured_offer: true,
      p_status: "published",
      p_cover_image_path: null,
      p_file_path: null,
      p_file_name: null,
      p_file_size_bytes: null,
      p_sort_order: 0,
    };
    const loadFeatured = async () => {
      const rows = await ok(
        "published featured offers",
        service.from("products").select("id, status").eq("is_featured_offer", true),
      );
      return (rows as Array<{ id: string; status: string }>).filter((row) => row.status === "published");
    };

    // Promote A: the previous offer is demoted in the same transaction.
    const idA = randomUUID();
    await ok(
      "rpc promote offer A",
      service.rpc("admin_save_product", {
        ...rpcBase,
        p_id: idA,
        p_slug: `${PREFIX}prod-rpc-a-${suffix}`,
      }),
    );
    created.productIds.add(idA);

    const afterA = await loadFeatured();
    assertEqual(afterA.length, 1, "one published featured offer after promoting A");
    assertEqual(afterA[0].id, idA, "A is the single published featured offer");
    const seedAfterA = await ok(
      "seed offer demoted by A",
      service.from("products").select("is_featured_offer").eq("id", seedOffer.id).single(),
    );
    assertEqual(seedAfterA.is_featured_offer, false, "previous offer demoted with A's promotion");

    // Promote B: the partial index allows exactly one — B replaces A.
    const idB = randomUUID();
    await ok(
      "rpc promote offer B",
      service.rpc("admin_save_product", {
        ...rpcBase,
        p_id: idB,
        p_slug: `${PREFIX}prod-rpc-b-${suffix}`,
      }),
    );
    created.productIds.add(idB);

    const afterB = await loadFeatured();
    assertEqual(afterB.length, 1, "one published featured offer after promoting B");
    assertEqual(afterB[0].id, idB, "B replaced A as the single published offer");
    const aRow = await ok(
      "A demoted by B",
      service.from("products").select("is_featured_offer").eq("id", idA).single(),
    );
    assertEqual(aRow.is_featured_offer, false, "A demoted when B was promoted");

    // Root categories are rejected inside the function (trigger, FR-6.8).
    const rootError = await expectError(
      "rpc with a root category",
      service.rpc("admin_save_product", {
        ...rpcBase,
        p_id: randomUUID(),
        p_slug: `${PREFIX}prod-rpc-root-${suffix}`,
        p_category_id: digitalRootId,
      }),
    );
    assert(
      /subcategory, not a root category/i.test(rootError.message),
      `expected the root-category guard, got: ${rootError.message}`,
    );

    // 0008 revokes execute from anon/authenticated — service role only.
    await expectError(
      "anon rpc",
      anon.rpc("admin_save_product", {
        ...rpcBase,
        p_id: randomUUID(),
        p_slug: `${PREFIX}prod-rpc-anon-${suffix}`,
      }),
    );
    await expectError(
      "customer rpc",
      userA.client.rpc("admin_save_product", {
        ...rpcBase,
        p_id: randomUUID(),
        p_slug: `${PREFIX}prod-rpc-cust-${suffix}`,
      }),
    );

    // Restore the captured offer so the store keeps exactly its seed state.
    await ok(
      "rpc restore the original featured offer",
      service.rpc("admin_save_product", {
        p_id: seedOffer.id,
        p_category_id: seedOffer.category_id,
        p_title: seedOffer.title,
        p_slug: seedOffer.slug,
        p_tagline: seedOffer.tagline,
        p_description: seedOffer.description,
        p_price_usd: seedOffer.price_usd,
        p_compare_at_price_usd: seedOffer.compare_at_price_usd,
        p_is_featured_offer: true,
        p_status: seedOffer.status,
        p_cover_image_path: seedOffer.cover_image_path,
        p_file_path: seedOffer.file_path,
        p_file_name: seedOffer.file_name,
        p_file_size_bytes: seedOffer.file_size_bytes,
        p_sort_order: seedOffer.sort_order,
      }),
    );

    const restored = await loadFeatured();
    assertEqual(restored.length, 1, "one published featured offer after the restore");
    assertEqual(restored[0].id, seedOffer.id, "original featured offer restored");
    const bAfterRestore = await ok(
      "B demoted by the restore",
      service.from("products").select("is_featured_offer").eq("id", idB).single(),
    );
    assertEqual(bAfterRestore.is_featured_offer, false, "B demoted when the original was restored");
  });

  await test("AC-12 product save: root → subcategory dependency enforced server-side", async () => {
    const base = {
      title: "RLS Test AC12 Product",
      tagline: "AC12 test tagline",
      description: "",
      priceUsd: "12",
      // Subcategory of digital-assets paired with the ebooks root below.
      categoryId: activeCategory.id,
      status: "draft",
      isFeaturedOffer: false,
    };

    const mismatch = await saveProductCore(service, {
      ...base,
      rootSlug: "ebooks",
      slug: `${PREFIX}prod-ac12-mismatch-${suffix}`,
    });
    assertEqual(mismatch.ok, false, "digital-assets subcategory + ebooks root must be rejected");
    assertEqual(
      fieldsOf(mismatch).categoryId,
      PRODUCT_MESSAGES.categoryMismatch,
      "categoryId mismatch message",
    );
    assertEqual(
      fieldsOf(mismatch).rootSlug,
      PRODUCT_MESSAGES.categoryMismatch,
      "rootSlug mismatch message",
    );

    const rootPick = await saveProductCore(service, {
      ...base,
      rootSlug: "digital-assets",
      categoryId: digitalRootId,
      slug: `${PREFIX}prod-ac12-root-${suffix}`,
    });
    assertEqual(rootPick.ok, false, "a root category can never be a product's category");
    assertEqual(
      fieldsOf(rootPick).categoryId,
      PRODUCT_MESSAGES.notASubcategory,
      "root-category rejection message",
    );

    const slugBase = `${PREFIX}prod-ac12-${suffix}`;
    const first = await saveProductCore(service, { ...base, rootSlug: "digital-assets", slug: slugBase });
    if (!first.ok) throw new Error(`valid save must succeed: ${first.message}`);
    created.productIds.add(first.productId);

    const second = await saveProductCore(service, {
      ...base,
      rootSlug: "digital-assets",
      title: "RLS Test AC12 Product Two",
      slug: slugBase,
    });
    if (!second.ok) throw new Error(`slug-collision save must succeed: ${second.message}`);
    created.productIds.add(second.productId);

    const stored = await ok(
      "second product slug",
      service.from("products").select("slug").eq("id", second.productId).single(),
    );
    assertEqual(stored.slug, `${slugBase}-2`, "duplicate slug gets the -2 suffix");
  });

  await test("AC-11 subcategory CRUD: create/update/toggle/delete honour product guards", async () => {
    const name = `RLS Test AC11 ${suffix}`;
    const slug = `${PREFIX}cat-ac11-${suffix}`;
    const createdResult = await createSubcategoryCore(service, {
      parentId: digitalRootId,
      name,
      slug,
      description: "",
      sortOrder: 950,
      isActive: true,
    });
    if (!createdResult.ok) throw new Error(`subcategory create failed: ${createdResult.message}`);

    const row = await ok(
      "load new subcategory",
      service.from("categories").select("id, name, slug, is_active").eq("slug", slug).single(),
    );
    created.categoryIds.add(row.id as string);

    const duplicate = await createSubcategoryCore(service, {
      parentId: digitalRootId,
      name,
      slug: `${slug}-dup`,
      description: "",
      sortOrder: 951,
      isActive: true,
    });
    assertEqual(duplicate.ok, false, "duplicate name under the same root must be rejected");
    assertEqual(fieldsOf(duplicate).name, CATEGORY_MESSAGES.nameTaken, "nameTaken field error");

    const renamed = `RLS Test AC11 Renamed ${suffix}`;
    const updated = await updateSubcategoryCore(service, row.id, {
      parentId: digitalRootId,
      name: renamed,
      slug,
      description: "",
      sortOrder: 950,
      isActive: true,
    });
    if (!updated.ok) throw new Error(`rename failed: ${updated.message}`);
    const publicRow = await ok(
      "anon sees the rename",
      anon.from("categories").select("name").eq("id", row.id).single(),
    );
    assertEqual(publicRow.name, renamed, "rename is publicly visible");

    const product = await createProduct({
      ...productBase,
      category_id: row.id,
      title: "RLS Test AC11 Product",
      slug: `${PREFIX}prod-ac11-${suffix}`,
    });

    const off = await toggleSubcategoryActiveCore(service, row.id);
    if (!off.ok) throw new Error(`deactivate failed: ${off.message}`);
    assert(
      /1 published product now hidden from the storefront/.test(off.message),
      `deactivate message should count the hidden product, got: ${off.message}`,
    );
    const hidden = await ok(
      "anon products_public while inactive",
      anon.from("products_public").select("id").eq("id", product.id),
    );
    assertEqual(hidden.length, 0, "product hidden from the storefront while its subcategory is off");

    const blocked = await deleteSubcategoryCore(service, row.id);
    assertEqual(blocked.ok, false, "delete blocked while products reference the subcategory");
    assert(
      /still use/.test(blocked.message) && /delete is blocked/i.test(blocked.message),
      `delete guard message, got: ${blocked.message}`,
    );

    const on = await toggleSubcategoryActiveCore(service, row.id);
    if (!on.ok) throw new Error(`reactivate failed: ${on.message}`);
    const restored = await ok(
      "anon products_public after reactivate",
      anon.from("products_public").select("id").eq("id", product.id),
    );
    assertEqual(restored.length, 1, "product visible again after reactivation");

    await ok(
      "delete the product first",
      service.from("products").delete().eq("id", product.id).select("id").single(),
    );
    const deleted = await deleteSubcategoryCore(service, row.id);
    if (!deleted.ok) throw new Error(`delete after reassign must succeed: ${deleted.message}`);
  });

  await test("AC-17f simultaneous review decisions: exactly one outcome and one email", async () => {
    const sent: EmailPayload[] = [];
    const send: EmailSender = async (payload) => {
      sent.push(payload);
      return { ok: true };
    };

    // Two concurrent approvals of the same order (FR-6.4 / S5).
    const orderX = await insertPendingOrder(`${PREFIX}txn-race-x-${suffix}`, userA);
    const xOutcomes = await Promise.all([
      approveOrderCore({ admin: service, orderId: orderX, reviewedBy: "rls-test", sendEmail: send }),
      approveOrderCore({ admin: service, orderId: orderX, reviewedBy: "rls-test", sendEmail: send }),
    ]);
    assertEqual(xOutcomes.filter((o) => o.ok).length, 1, "exactly one approval wins the race");
    assertEqual(
      xOutcomes.filter((o) => !o.ok && o.code === "conflict").length,
      1,
      "the losing approval reports a conflict",
    );
    assertEqual(sent.length, 1, "the losing approval sends no email");
    assertEqual(sent[0]?.kind, "E3", "the winner sends the E3 delivery email");
    const xRow = await ok(
      "order X after the race",
      service.from("orders").select("status, reviewed_by").eq("id", orderX).single(),
    );
    assertEqual(xRow.status, "approved", "order X ends approved");
    assertEqual(xRow.reviewed_by, "rls-test", "the winner is recorded as reviewer");

    // Approve vs reject racing on a second order — same guarantee.
    const orderY = await insertPendingOrder(`${PREFIX}txn-race-y-${suffix}`, userB);
    const yOutcomes = await Promise.all([
      approveOrderCore({ admin: service, orderId: orderY, reviewedBy: "rls-test", sendEmail: send }),
      rejectOrderCore({
        admin: service,
        orderId: orderY,
        reviewedBy: "rls-test",
        reason: "Duplicate transaction ID",
        sendEmail: send,
      }),
    ]);
    assertEqual(yOutcomes.filter((o) => o.ok).length, 1, "exactly one decision wins");
    assertEqual(
      yOutcomes.filter((o) => !o.ok && o.code === "conflict").length,
      1,
      "the losing decision reports a conflict",
    );
    assertEqual(sent.length, 2, "the losing decision sends no second email");

    const approved = yOutcomes.some((o) => o.ok && o.status === "approved");
    const yRow = await ok(
      "order Y after the race",
      service.from("orders").select("status, rejection_reason").eq("id", orderY).single(),
    );
    assertEqual(yRow.status, approved ? "approved" : "rejected", "final status matches the winner");
    if (!approved) {
      assertEqual(yRow.rejection_reason, "Duplicate transaction ID", "rejection reason stored");
    }

    const lastEmail = sent[1];
    const delivery =
      lastEmail && (lastEmail.kind === "E3" || lastEmail.kind === "E4") ? lastEmail : null;
    assert(delivery, "the second email must be a delivery email");
    assertEqual(delivery.kind, approved ? "E3" : "E4", "email kind matches the winning decision");
    assertEqual(delivery.orderId, orderY, "the email targets the raced order");
  });

  await test("AC-17g duplicate transaction IDs: blocked while pending/approved, allowed once rejected", async () => {
    const txn = `${PREFIX}txn-dup-${suffix}`;
    const insertOrder = (user: TestUser, status: string, extra: Record<string, unknown> = {}) =>
      service
        .from("orders")
        .insert({
          user_id: user.id,
          product_id: activePublished.id,
          product_title: activePublished.title,
          payment_method_id: activePm.id,
          payment_method_name: activePm.name,
          amount_usd: 10,
          full_name: "RLS Test",
          email: user.email,
          phone: "+10000000000",
          transaction_id: txn,
          status,
          ...extra,
        })
        .select("id, status")
        .single();

    const pending = await ok("first pending order with the txn", insertOrder(userA, "pending"));
    created.orderIds.add(pending.id as string);

    // The partial index only covers pending/approved — a rejected twin is
    // legitimate history and the admin warning must still see both rows.
    const rejected = await ok(
      "rejected order with the same txn",
      insertOrder(userB, "rejected", {
        rejection_reason: "Duplicate transaction ID",
        reviewed_by: "rls-test",
        reviewed_at: new Date().toISOString(),
      }),
    );
    created.orderIds.add(rejected.id as string);

    const dupError = await expectError(
      "second pending order with the same txn",
      insertOrder(userA, "pending"),
    );
    assertEqual(dupError.code, "23505", "duplicate txn error code");

    const matches = await ok(
      "admin duplicate-txn query",
      service.from("orders").select("id, status").eq("transaction_id", txn),
    );
    assert(
      (matches as unknown[]).length >= 2,
      `duplicate warning should surface both orders, got ${String((matches as unknown[]).length)}`,
    );
  });

  return;
}

main()
  .catch((error: unknown) => {
    console.error(`[rls] fatal: ${error instanceof Error ? error.message : String(error)}`);
    failures.push(`fatal: ${error instanceof Error ? error.message : String(error)}`);
  })
  .finally(async () => {
    try {
      await cleanup();
    } catch (error) {
      console.error(`[rls] cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log(`\n[rls] passed=${passed} failed=${failures.length}`);
    if (failures.length > 0) {
      process.exitCode = 1;
    }
  });
