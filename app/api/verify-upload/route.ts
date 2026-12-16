import sharp from "sharp";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "spike-test";

/**
 * Downloads the object that the browser uploaded directly, then runs sharp on it.
 * Spike-only: the production download route only ever issues a 302 (specs FR-5).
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

  const body = (await request.json().catch(() => ({}))) as { path?: string };
  const path = body.path ?? "";
  if (!path.startsWith("spike/")) {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  const started = Date.now();
  const download = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${encodeURIComponent(path)}`, {
    headers: { apikey: secretKey },
    cache: "no-store",
  });

  if (!download.ok) {
    return NextResponse.json(
      { error: `download failed (${download.status})` },
      { status: 502 },
    );
  }

  const buffer = Buffer.from(await download.arrayBuffer());
  const metadata = await sharp(buffer).metadata();
  const thumbnail = await sharp(buffer)
    .resize({ width: 600, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  return NextResponse.json({
    ok: true,
    storedBytes: buffer.length,
    storedMB: Number((buffer.length / 1048576).toFixed(2)),
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    thumbnailBytes: thumbnail.length,
    elapsedMs: Date.now() - started,
  });
}
