/**
 * scripts/promote-admin.ts — admin provisioning (FR-6.2, plan.md M6 T6.1).
 *
 * Local, service-role only. Promotes an email listed in ADMIN_EMAILS by
 * setting app_metadata.role = "admin" — a value no client can write. The
 * allowlist decides who *may* be promoted; it is never read by any
 * authorization check (FR-8.6). MFA (TOTP) enrollment is enforced
 * separately: /admin is unreachable until the session reaches aal2
 * (/admin/mfa, proxy.ts + requireAdmin).
 *
 * Usage: npm run promote-admin -- <admin-email>
 * Reads: .env.local (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *        ADMIN_EMAILS). Refuses any key that is not a service-role credential.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseEnv } from "../lib/env";
import { promoteAdmin, type ProvisioningUser } from "../lib/auth/provisioning";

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

/** Reads the `role` claim of a legacy JWT key, or null when not a JWT. */
function decodeJwtRole(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  loadDotEnvLocal();

  const email = (process.argv[2] ?? "").trim();
  if (!email || email.startsWith("-")) {
    console.error("Usage: npm run promote-admin -- <admin-email>");
    process.exit(1);
  }

  const env = parseEnv(process.env);
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const isSecretKey = serviceKey.startsWith("sb_secret_");
  const jwtRole = serviceKey.startsWith("eyJ")
    ? decodeJwtRole(serviceKey)
    : null;
  if (!isSecretKey && jwtRole !== "service_role") {
    console.error(
      "SUPABASE_SERVICE_ROLE_KEY is not a service-role credential — refusing to run.",
    );
    process.exit(1);
  }

  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  // The Admin API has no email filter — page through users (bounded).
  const findUserByEmail = async (
    needle: string,
  ): Promise<ProvisioningUser | null> => {
    for (let page = 1; page <= 10; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (error) throw new Error(`listUsers failed: ${error.message}`);
      const users = data?.users ?? [];
      const hit = users.find((user) => (user.email ?? "").toLowerCase() === needle);
      if (hit) return { id: hit.id, app_metadata: hit.app_metadata };
      if (users.length < 1000) break;
    }
    return null;
  };

  const result = await promoteAdmin({
    email,
    allowlistCsv: env.ADMIN_EMAILS,
    findUserByEmail,
    updateUser: async (userId, appMetadata) => {
      const { error } = await supabase.auth.admin.updateUserById(userId, {
        app_metadata: appMetadata,
      });
      if (error) throw new Error(`updateUserById failed: ${error.message}`);
    },
  });

  if (!result.ok) {
    console.error(`✗ ${result.message}`);
    process.exit(1);
  }

  if (result.changed) {
    console.log(`✓ ${email} now has app_metadata.role='admin'.`);
  } else {
    console.log(`• ${email} is already an admin — nothing to do.`);
  }
  console.log(
    "Next: sign in at /login — TOTP enrollment at /admin/mfa is required before /admin is reachable (aal2).",
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
