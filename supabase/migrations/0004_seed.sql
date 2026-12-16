-- 0004_seed.sql — seed catalog (specs.md §10, plan.md T1.7)
-- Two fixed roots + all initial subcategories (active, ordered by sort_order)
-- + seed products mapped to their subcategories, with one published featured
-- offer (the bundle, compare-at $149 -> $79). Idempotent: on conflict do nothing.
-- Keep in sync with scripts/seed.ts (same deterministic UUIDs and slugs).

-- ── Root categories (immutable in v1) ───────────────────────────────────────
insert into public.categories (id, parent_id, name, slug, description, sort_order, is_active)
values
  ('a0000000-0000-4000-8000-000000000001', null, 'Digital Assets', 'digital-assets',
   'Ready-to-use digital products: designs, templates, tools and workflows.', 0, true),
  ('a0000000-0000-4000-8000-000000000002', null, 'Ebooks', 'ebooks',
   'Practical ebooks for creators, freelancers and small teams.', 1, true)
on conflict do nothing;

-- ── Digital Assets subcategories (15) ───────────────────────────────────────
insert into public.categories (id, parent_id, name, slug, description, sort_order, is_active)
values
  ('a0000000-0000-4000-8000-000000000101', 'a0000000-0000-4000-8000-000000000001', 'Design Assets',        'design-assets',         'Editable design resources for brands, packaging and campaigns.', 1,  true),
  ('a0000000-0000-4000-8000-000000000102', 'a0000000-0000-4000-8000-000000000001', 'Mockups',              'mockups',               'Photorealistic device and product mockups.', 2,  true),
  ('a0000000-0000-4000-8000-000000000103', 'a0000000-0000-4000-8000-000000000001', 'PSDs',                 'psds',                  'Layered Photoshop source files.', 3,  true),
  ('a0000000-0000-4000-8000-000000000104', 'a0000000-0000-4000-8000-000000000001', 'PNGs',                 'pngs',                  'Ready-to-use transparent PNG graphics.', 4,  true),
  ('a0000000-0000-4000-8000-000000000105', 'a0000000-0000-4000-8000-000000000001', 'Templates',            'templates',             'Reusable templates for documents, social posts and presentations.', 5,  true),
  ('a0000000-0000-4000-8000-000000000106', 'a0000000-0000-4000-8000-000000000001', 'Icons',                'icons',                 'Icon sets for apps, websites and slides.', 6,  true),
  ('a0000000-0000-4000-8000-000000000107', 'a0000000-0000-4000-8000-000000000001', 'Fonts',                'fonts',                 'Typefaces and font families for commercial projects.', 7,  true),
  ('a0000000-0000-4000-8000-000000000108', 'a0000000-0000-4000-8000-000000000001', 'Textures',             'textures',              'High-resolution surface and background textures.', 8,  true),
  ('a0000000-0000-4000-8000-000000000109', 'a0000000-0000-4000-8000-000000000001', 'Text Effects',         'text-effects',          'Editable text styles and layer effects.', 9,  true),
  ('a0000000-0000-4000-8000-00000000010a', 'a0000000-0000-4000-8000-000000000001', 'Plugins',              'plugins',               'Plugins and add-ons for creative tools.', 10, true),
  ('a0000000-0000-4000-8000-00000000010b', 'a0000000-0000-4000-8000-000000000001', 'AI Tools',             'ai-tools',              'Digital tools powered by AI for everyday work.', 11, true),
  ('a0000000-0000-4000-8000-00000000010c', 'a0000000-0000-4000-8000-000000000001', 'AI Workflows',         'ai-workflows',          'Step-by-step automations that save hours every week.', 12, true),
  ('a0000000-0000-4000-8000-00000000010d', 'a0000000-0000-4000-8000-000000000001', 'Tutorials & Guides',   'tutorials-guides',      'Practical guides for tools and workflows.', 13, true),
  ('a0000000-0000-4000-8000-00000000010e', 'a0000000-0000-4000-8000-000000000001', 'Courses',              'courses',               'Self-paced courses delivered as downloadable files (no LMS).', 14, true),
  ('a0000000-0000-4000-8000-00000000010f', 'a0000000-0000-4000-8000-000000000001', 'Other Digital Resources', 'other-digital-resources', 'Bundles and other downloadable digital resources.', 15, true)
on conflict do nothing;

-- ── Ebooks subcategories (7) ────────────────────────────────────────────────
insert into public.categories (id, parent_id, name, slug, description, sort_order, is_active)
values
  ('a0000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000002', 'AI & Technology',              'ai-technology',                 'Ebooks about AI and emerging technology.', 1, true),
  ('a0000000-0000-4000-8000-000000000202', 'a0000000-0000-4000-8000-000000000002', 'Graphic Design',               'graphic-design',                'Ebooks for designers and visual creatives.', 2, true),
  ('a0000000-0000-4000-8000-000000000203', 'a0000000-0000-4000-8000-000000000002', 'Business & Entrepreneurship',  'business-entrepreneurship',     'Ebooks on building and running a business.', 3, true),
  ('a0000000-0000-4000-8000-000000000204', 'a0000000-0000-4000-8000-000000000002', 'Digital Marketing',            'digital-marketing',             'Ebooks on marketing online.', 4, true),
  ('a0000000-0000-4000-8000-000000000205', 'a0000000-0000-4000-8000-000000000002', 'YouTube Content Creation',     'youtube-content-creation',      'Ebooks for video creators.', 5, true),
  ('a0000000-0000-4000-8000-000000000206', 'a0000000-0000-4000-8000-000000000002', 'Personal Development & Habits','personal-development-habits',   'Ebooks on productivity and habits.', 6, true),
  ('a0000000-0000-4000-8000-000000000207', 'a0000000-0000-4000-8000-000000000002', 'Other Educational Ebooks',     'other-ebooks',                  'General educational ebooks.', 7, true)
on conflict do nothing;

-- ── Seed products (5 regular + 1 featured offer) ────────────────────────────
-- Deliverables are placeholder files; the admin replaces file_path/file_name
-- with real uploads before launch (specs.md §10).
insert into public.products (
  id, category_id, title, slug, tagline, description,
  price_usd, compare_at_price_usd, is_featured_offer, status, sort_order, created_at
)
values
  (
    'b0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-00000000010c',
    'Lead Follow-up Automation',
    'lead-follow-up-automation',
    'A ready-to-import automation that follows up with every new lead within minutes.',
    E'# Lead Follow-up Automation\n\nTurn every new enquiry into a nurtured conversation - automatically.\n\n## What''s included\n- A guided workflow blueprint you can rebuild in your CRM or automation tool\n- A step-by-step setup checklist\n- Suggested follow-up messages for days 1, 3 and 7\n\n## Who it''s for\nFreelancers and small teams that collect leads by email or form and lose track of replies.',
    49.00, null, false, 'published', 0, now() - interval '10 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-00000000010c',
    'Content Repurposing Workflow',
    'content-repurposing-workflow',
    'Turn one long-form piece into a week of social posts with a repeatable workflow.',
    E'# Content Repurposing Workflow\n\nGet more mileage from every article, video or podcast episode.\n\n## What''s included\n- A repeatable repurposing workflow you can run in under an hour\n- Channel-specific checklists for blogs, LinkedIn, X and email\n- Prompt templates for rewriting without losing your voice\n\n## Who it''s for\nCreators and marketers who publish consistently and want to save production time.',
    39.00, null, false, 'published', 0, now() - interval '9 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000003',
    'a0000000-0000-4000-8000-00000000010e',
    'Practical AI for Small Teams',
    'practical-ai-for-small-teams',
    'A focused course on putting AI to work in everyday operations - one file, no LMS.',
    E'# Practical AI for Small Teams\n\nA focused, self-paced course for teams that want useful results from AI without the hype.\n\n## What you''ll learn\n- Where AI saves time in sales, support and admin\n- How to write reliable briefs and prompts\n- Simple guardrails for quality and data privacy\n- A 30-day rollout plan for your team\n\n## Delivery\nOne downloadable course file with all lessons and worksheets. No LMS, no streaming - keep it forever.',
    129.00, null, false, 'published', 0, now() - interval '8 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000004',
    'a0000000-0000-4000-8000-000000000207',
    'The AI-First Solopreneur',
    'the-ai-first-solopreneur',
    'A practical ebook on using AI tools to run a lean, profitable one-person business.',
    E'# The AI-First Solopreneur\n\nRun a leaner one-person business by pairing clear systems with practical AI tools.\n\n## Inside the ebook\n- Choosing the right tools for your workflow\n- Automating admin, content and client follow-up\n- Staying human where it matters\n- Real examples you can copy today\n\nFormat: downloadable PDF ebook.',
    19.00, null, false, 'published', 0, now() - interval '7 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000005',
    'a0000000-0000-4000-8000-000000000207',
    'Freelance Pricing Playbook',
    'freelance-pricing-playbook',
    'A clear framework for pricing projects with confidence and protecting your margins.',
    E'# Freelance Pricing Playbook\n\nStop guessing what to charge.\n\n## Inside the ebook\n- How to calculate a sustainable day rate\n- Value-based pricing explained simply\n- When and how to raise your prices\n- Templates for quotes and scope changes\n\nFormat: downloadable PDF ebook.',
    12.00, null, false, 'published', 0, now() - interval '6 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000006',
    'a0000000-0000-4000-8000-00000000010f',
    'Digital Business Starter Bundle',
    'digital-business-starter-bundle',
    'Everything you need to launch: a practical AI course, a growth ebook and ready-to-use workflows.',
    E'# Digital Business Starter Bundle\n\nEverything you need to launch and run a smarter digital business, in one download.\n\n## What''s included\n- Practical AI for Small Teams (course)\n- The AI-First Solopreneur (ebook)\n- Lead Follow-up Automation (workflow)\n- Content Repurposing Workflow (workflow)\n\nDelivered as one downloadable ZIP file. Original price $149, offer price $79.',
    79.00, 149.00, true, 'published', 0, now() - interval '1 day'
  )
on conflict do nothing;
