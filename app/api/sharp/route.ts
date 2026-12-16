import sharp from "sharp";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Proves the native sharp binary runs on Hostinger (ARM/x64, glibc). */
export async function GET() {
  const started = Date.now();

  const source = await sharp({
    create: {
      width: 1600,
      height: 1200,
      channels: 3,
      background: { r: 24, g: 122, b: 196 },
    },
  })
    .jpeg({ quality: 82 })
    .toBuffer();

  const metadata = await sharp(source).metadata();
  const resized = await sharp(source)
    .resize({ width: 800, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  return NextResponse.json({
    ok: true,
    sharp: sharp.versions?.sharp ?? null,
    libvips: sharp.versions?.vips ?? null,
    sourceBytes: source.length,
    sourceSize: `${metadata.width}x${metadata.height}`,
    resizedBytes: resized.length,
    ms: Date.now() - started,
  });
}
