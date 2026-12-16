/**
 * scripts/seed.ts — idempotent seed of the specs.md §10 catalog via the
 * service-role Supabase client (plan.md T1.7). Same data as
 * supabase/migrations/0004_seed.sql: two fixed roots, all initial
 * subcategories (active, ordered) and the seed products with one published
 * featured offer (bundle, compare-at $149 -> $79).
 *
 * Usage: npm run seed   (requires migrations 0001–0003 applied; reads .env.local)
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseEnv } from "../lib/env";

function loadDotEnvLocal(): void {
  const file = path.join(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  const content = readFileSync(file, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

type CategorySeed = {
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

const ROOTS: CategorySeed[] = [
  {
    slug: "digital-assets",
    name: "Digital Assets",
    description: "Ready-to-use digital products: designs, templates, tools and workflows.",
    sort_order: 0,
  },
  {
    slug: "ebooks",
    name: "Ebooks",
    description: "Practical ebooks for creators, freelancers and small teams.",
    sort_order: 1,
  },
];

const SUBCATEGORIES: Record<string, CategorySeed[]> = {
  "digital-assets": [
    { slug: "design-assets", name: "Design Assets", description: "Editable design resources for brands, packaging and campaigns.", sort_order: 1 },
    { slug: "mockups", name: "Mockups", description: "Photorealistic device and product mockups.", sort_order: 2 },
    { slug: "psds", name: "PSDs", description: "Layered Photoshop source files.", sort_order: 3 },
    { slug: "pngs", name: "PNGs", description: "Ready-to-use transparent PNG graphics.", sort_order: 4 },
    { slug: "templates", name: "Templates", description: "Reusable templates for documents, social posts and presentations.", sort_order: 5 },
    { slug: "icons", name: "Icons", description: "Icon sets for apps, websites and slides.", sort_order: 6 },
    { slug: "fonts", name: "Fonts", description: "Typefaces and font families for commercial projects.", sort_order: 7 },
    { slug: "textures", name: "Textures", description: "High-resolution surface and background textures.", sort_order: 8 },
    { slug: "text-effects", name: "Text Effects", description: "Editable text styles and layer effects.", sort_order: 9 },
    { slug: "plugins", name: "Plugins", description: "Plugins and add-ons for creative tools.", sort_order: 10 },
    { slug: "ai-tools", name: "AI Tools", description: "Digital tools powered by AI for everyday work.", sort_order: 11 },
    { slug: "ai-workflows", name: "AI Workflows", description: "Step-by-step automations that save hours every week.", sort_order: 12 },
    { slug: "tutorials-guides", name: "Tutorials & Guides", description: "Practical guides for tools and workflows.", sort_order: 13 },
    { slug: "courses", name: "Courses", description: "Self-paced courses delivered as downloadable files (no LMS).", sort_order: 14 },
    { slug: "other-digital-resources", name: "Other Digital Resources", description: "Bundles and other downloadable digital resources.", sort_order: 15 },
  ],
  ebooks: [
    { slug: "ai-technology", name: "AI & Technology", description: "Ebooks about AI and emerging technology.", sort_order: 1 },
    { slug: "graphic-design", name: "Graphic Design", description: "Ebooks for designers and visual creatives.", sort_order: 2 },
    { slug: "business-entrepreneurship", name: "Business & Entrepreneurship", description: "Ebooks on building and running a business.", sort_order: 3 },
    { slug: "digital-marketing", name: "Digital Marketing", description: "Ebooks on marketing online.", sort_order: 4 },
    { slug: "youtube-content-creation", name: "YouTube Content Creation", description: "Ebooks for video creators.", sort_order: 5 },
    { slug: "personal-development-habits", name: "Personal Development & Habits", description: "Ebooks on productivity and habits.", sort_order: 6 },
    { slug: "other-ebooks", name: "Other Educational Ebooks", description: "General educational ebooks.", sort_order: 7 },
  ],
};

type ProductSeed = {
  slug: string;
  categorySlug: string;
  title: string;
  tagline: string;
  description: string;
  price_usd: number;
  compare_at_price_usd: number | null;
  is_featured_offer: boolean;
};

const PRODUCTS: ProductSeed[] = [
  {
    slug: "lead-follow-up-automation",
    categorySlug: "ai-workflows",
    title: "Lead Follow-up Automation",
    tagline: "A ready-to-import automation that follows up with every new lead within minutes.",
    description:
      "# Lead Follow-up Automation\n\nTurn every new enquiry into a nurtured conversation - automatically.\n\n## What's included\n- A guided workflow blueprint you can rebuild in your CRM or automation tool\n- A step-by-step setup checklist\n- Suggested follow-up messages for days 1, 3 and 7\n\n## Who it's for\nFreelancers and small teams that collect leads by email or form and lose track of replies.",
    price_usd: 49,
    compare_at_price_usd: null,
    is_featured_offer: false,
  },
  {
    slug: "content-repurposing-workflow",
    categorySlug: "ai-workflows",
    title: "Content Repurposing Workflow",
    tagline: "Turn one long-form piece into a week of social posts with a repeatable workflow.",
    description:
      "# Content Repurposing Workflow\n\nGet more mileage from every article, video or podcast episode.\n\n## What's included\n- A repeatable repurposing workflow you can run in under an hour\n- Channel-specific checklists for blogs, LinkedIn, X and email\n- Prompt templates for rewriting without losing your voice\n\n## Who it's for\nCreators and marketers who publish consistently and want to save production time.",
    price_usd: 39,
    compare_at_price_usd: null,
    is_featured_offer: false,
  },
  {
    slug: "practical-ai-for-small-teams",
    categorySlug: "courses",
    title: "Practical AI for Small Teams",
    tagline: "A focused course on putting AI to work in everyday operations - one file, no LMS.",
    description:
      "# Practical AI for Small Teams\n\nA focused, self-paced course for teams that want useful results from AI without the hype.\n\n## What you'll learn\n- Where AI saves time in sales, support and admin\n- How to write reliable briefs and prompts\n- Simple guardrails for quality and data privacy\n- A 30-day rollout plan for your team\n\n## Delivery\nOne downloadable course file with all lessons and worksheets. No LMS, no streaming - keep it forever.",
    price_usd: 129,
    compare_at_price_usd: null,
    is_featured_offer: false,
  },
  {
    slug: "the-ai-first-solopreneur",
    categorySlug: "other-ebooks",
    title: "The AI-First Solopreneur",
    tagline: "A practical ebook on using AI tools to run a lean, profitable one-person business.",
    description:
      "# The AI-First Solopreneur\n\nRun a leaner one-person business by pairing clear systems with practical AI tools.\n\n## Inside the ebook\n- Choosing the right tools for your workflow\n- Automating admin, content and client follow-up\n- Staying human where it matters\n- Real examples you can copy today\n\nFormat: downloadable PDF ebook.",
    price_usd: 19,
    compare_at_price_usd: null,
    is_featured_offer: false,
  },
  {
    slug: "freelance-pricing-playbook",
    categorySlug: "other-ebooks",
    title: "Freelance Pricing Playbook",
    tagline: "A clear framework for pricing projects with confidence and protecting your margins.",
    description:
      "# Freelance Pricing Playbook\n\nStop guessing what to charge.\n\n## Inside the ebook\n- How to calculate a sustainable day rate\n- Value-based pricing explained simply\n- When and how to raise your prices\n- Templates for quotes and scope changes\n\nFormat: downloadable PDF ebook.",
    price_usd: 12,
    compare_at_price_usd: null,
    is_featured_offer: false,
  },
  {
    slug: "digital-business-starter-bundle",
    categorySlug: "other-digital-resources",
    title: "Digital Business Starter Bundle",
    tagline: "Everything you need to launch: a practical AI course, a growth ebook and ready-to-use workflows.",
    description:
      "# Digital Business Starter Bundle\n\nEverything you need to launch and run a smarter digital business, in one download.\n\n## What's included\n- Practical AI for Small Teams (course)\n- The AI-First Solopreneur (ebook)\n- Lead Follow-up Automation (workflow)\n- Content Repurposing Workflow (workflow)\n\nDelivered as one downloadable ZIP file. Original price $149, offer price $79.",
    price_usd: 79,
    compare_at_price_usd: 149,
    is_featured_offer: true,
  },
];

async function main(): Promise<void> {
  loadDotEnvLocal();
  const env = parseEnv(process.env);

  const supabase = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );

  const { error: rootsError } = await supabase
    .from("categories")
    .upsert(
      ROOTS.map((root) => ({ ...root, parent_id: null, is_active: true })),
      { onConflict: "slug", ignoreDuplicates: true },
    );
  if (rootsError) throw new Error(`seed roots failed: ${rootsError.message}`);

  const { data: rootRows, error: rootFetchError } = await supabase
    .from("categories")
    .select("id, slug")
    .in("slug", ROOTS.map((root) => root.slug));
  if (rootFetchError) throw new Error(`fetch roots failed: ${rootFetchError.message}`);
  const rootIds = new Map((rootRows ?? []).map((row) => [row.slug as string, row.id as string]));

  const subRows: Array<CategorySeed & { parent_id: string }> = [];
  for (const root of ROOTS) {
    const parentId = rootIds.get(root.slug);
    if (!parentId) throw new Error(`root category not found after seed: ${root.slug}`);
    for (const sub of SUBCATEGORIES[root.slug] ?? []) {
      subRows.push({ ...sub, parent_id: parentId });
    }
  }

  const { error: subError } = await supabase
    .from("categories")
    .upsert(
      subRows.map((sub) => ({ ...sub, is_active: true })),
      { onConflict: "slug", ignoreDuplicates: true },
    );
  if (subError) throw new Error(`seed subcategories failed: ${subError.message}`);

  const { data: categoryRows, error: categoryFetchError } = await supabase
    .from("categories")
    .select("id, slug")
    .in("slug", subRows.map((sub) => sub.slug));
  if (categoryFetchError) throw new Error(`fetch subcategories failed: ${categoryFetchError.message}`);
  const categoryIds = new Map(
    (categoryRows ?? []).map((row) => [row.slug as string, row.id as string]),
  );

  const productRows = PRODUCTS.map((product) => {
    const categoryId = categoryIds.get(product.categorySlug);
    if (!categoryId) throw new Error(`subcategory not found after seed: ${product.categorySlug}`);
    return {
      category_id: categoryId,
      title: product.title,
      slug: product.slug,
      tagline: product.tagline,
      description: product.description,
      price_usd: product.price_usd,
      compare_at_price_usd: product.compare_at_price_usd,
      is_featured_offer: product.is_featured_offer,
      status: "published" as const,
      sort_order: 0,
    };
  });

  const { error: productsError } = await supabase
    .from("products")
    .upsert(productRows, { onConflict: "slug", ignoreDuplicates: true });
  if (productsError) throw new Error(`seed products failed: ${productsError.message}`);

  const { data: offers, error: offerError } = await supabase
    .from("products")
    .select("slug")
    .eq("is_featured_offer", true)
    .eq("status", "published");
  if (offerError) throw new Error(`verify featured offer failed: ${offerError.message}`);

  console.log(
    `[seed] roots=${ROOTS.length} subcategories=${subRows.length} products=${PRODUCTS.length} published_featured_offer=${offers?.length ?? 0}`,
  );
}

main().catch((error: unknown) => {
  console.error(`[seed] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
