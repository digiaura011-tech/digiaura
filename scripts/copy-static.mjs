// Copies .next/static and public/ into the standalone output.
// Next.js `output: "standalone"` does not copy them automatically, so without
// this step the standalone server returns HTML without CSS/JS.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const standaloneDir = path.join(root, ".next", "standalone");

if (!existsSync(standaloneDir)) {
  console.error(
    "[copy-static] .next/standalone not found — run with next.config output: 'standalone'",
  );
  process.exit(1);
}

const staticSrc = path.join(root, ".next", "static");
const staticDest = path.join(standaloneDir, ".next", "static");
if (existsSync(staticSrc)) {
  mkdirSync(path.dirname(staticDest), { recursive: true });
  cpSync(staticSrc, staticDest, { recursive: true, force: true });
  console.log("[copy-static] copied .next/static -> .next/standalone/.next/static");
} else {
  console.warn("[copy-static] .next/static not found (was the build successful?)");
}

const publicSrc = path.join(root, "public");
const publicDest = path.join(standaloneDir, "public");
if (existsSync(publicSrc)) {
  mkdirSync(publicDest, { recursive: true });
  cpSync(publicSrc, publicDest, { recursive: true, force: true });
  console.log("[copy-static] copied public -> .next/standalone/public");
}
