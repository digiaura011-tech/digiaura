import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Spike-only bucket; dropped after T0.9 evidence is recorded. */
const BUCKET = "spike-test";

/**
 * Mints a Supabase Storage signed upload URL with the service key, so the browser
 * uploads bytes straight to Storage — the server never receives the file.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing at runtime" },
      { status: 500 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { name?: string; bytes?: number };
  const safeName = String(body.name ?? "payment-screenshot.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `spike/${Date.now()}-${safeName}`;

  const upstream = await fetch(
    `${supabaseUrl}/storage/v1/object/upload/sign/${BUCKET}/${encodeURIComponent(path)}`,
    {
      method: "POST",
      headers: { apikey: secretKey, "Content-Type": "application/json" },
      body: JSON.stringify({}),
      cache: "no-store",
    },
  );

  const text = await upstream.text();
  if (!upstream.ok) {
    return NextResponse.json(
      { error: `sign failed (${upstream.status}): ${text.slice(0, 300)}` },
      { status: 502 },
    );
  }

  const signed = JSON.parse(text) as { url: string; token: string };

  return NextResponse.json({
    bucket: BUCKET,
    path,
    signedUrl: signed.url,
    token: signed.token,
    declaredBytes: body.bytes ?? null,
  });
}
