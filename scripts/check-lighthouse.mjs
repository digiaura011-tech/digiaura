#!/usr/bin/env node
/**
 * Lighthouse report gate (specs.md §7 Performance, plan.md T2.10):
 * every supplied JSON report must score at least LIGHTHOUSE_MIN_SCORE (default 85)
 * in each audited category. Prints the scores so CI logs hold the evidence.
 */
import { readFileSync } from "node:fs";

const threshold = Number(process.env.LIGHTHOUSE_MIN_SCORE ?? "85");
const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: node scripts/check-lighthouse.mjs <report.json> [...]");
  process.exit(2);
}

let failed = 0;

for (const file of files) {
  let lhr;
  try {
    lhr = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    failed += 1;
    console.error(`[lighthouse] FAIL could not read ${file}: ${error.message}`);
    continue;
  }

  const scores = {};
  for (const [key, category] of Object.entries(lhr.categories ?? {})) {
    scores[key] = Math.round((category.score ?? 0) * 100);
  }
  const formFactor = lhr.configSettings?.formFactor ?? "unknown";
  const name = file.split(/[\\/]/).pop();
  console.log(`[lighthouse] ${name} (${formFactor}): ${JSON.stringify(scores)}`);

  const below = Object.entries(scores).filter(([, score]) => score < threshold);
  if (below.length > 0) {
    failed += 1;
    console.error(
      `[lighthouse] FAIL ${name}: ${below.map(([key, score]) => `${key}=${score}`).join(", ")} below ${threshold}`,
    );
  }
}

if (failed > 0) {
  console.error(`[lighthouse] ${failed} of ${files.length} report(s) failed the ${threshold} gate`);
  process.exit(1);
}

console.log(`[lighthouse] ${files.length} report(s) passed every category >= ${threshold}`);
