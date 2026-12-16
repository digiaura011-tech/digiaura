import { access, cp, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";

/**
 * `output: "standalone"` does not copy `.next/static` or `public` into the
 * standalone bundle. Hostinger starts the app with `node .next/standalone/server.js`,
 * so both must sit next to that server or pages load without CSS/JS.
 */
const root = process.cwd();
const standalone = join(root, ".next", "standalone");

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(standalone))) {
  console.error('[copy-static] .next/standalone is missing — is output: "standalone" set?');
  process.exit(1);
}

await mkdir(join(standalone, ".next"), { recursive: true });
await cp(join(root, ".next", "static"), join(standalone, ".next", "static"), { recursive: true });

if (await exists(join(root, "public"))) {
  await cp(join(root, "public"), join(standalone, "public"), { recursive: true });
}

console.log("[copy-static] .next/static and public copied into .next/standalone");
