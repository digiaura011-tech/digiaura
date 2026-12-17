import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runHourlyMaintenance } from "@/lib/cron/hourly";
import { getEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Hourly maintenance endpoint (T3.12). Triggered by .github/workflows/cron.yml
 * with the CRON_SECRET header (x-cron-secret or Authorization: Bearer).
 * Exempt from auth cookies; never cached.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function providedSecret(request: Request): string | null {
  const header = request.headers.get("x-cron-secret");
  if (header) return header;
  const authorization = request.headers.get("authorization");
  if (authorization && authorization.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return null;
}

export async function GET(request: Request) {
  let expected: string;
  try {
    expected = getEnv().CRON_SECRET;
  } catch {
    return NextResponse.json({ ok: false, error: "server_misconfigured" }, { status: 500 });
  }

  const provided = providedSecret(request);
  if (!provided || !safeEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const env = getEnv();
    const stats = await runHourlyMaintenance({
      admin,
      siteUrl: env.NEXT_PUBLIC_SITE_URL,
    });
    return NextResponse.json(stats, {
      status: 200,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: "hourly_job_failed",
        detail: error instanceof Error ? error.message : "unknown",
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
