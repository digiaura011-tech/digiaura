import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Presence-only check — never returns secret values. */
const NAMES = [
  "SPIKE_ENV_CHECK",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
];

export async function GET() {
  const vars = Object.fromEntries(
    NAMES.map((name) => {
      const value = process.env[name];
      return [
        name,
        {
          present: typeof value === "string" && value.length > 0,
          length: value?.length ?? 0,
        },
      ];
    }),
  );

  return NextResponse.json({
    vars,
    spikeValue: process.env.SPIKE_ENV_CHECK ?? null,
    note: "SPIKE_ENV_CHECK is the value set in hPanel — proving runtime env access.",
  });
}
