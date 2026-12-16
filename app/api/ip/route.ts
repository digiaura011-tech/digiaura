import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** T0.9 client-IP check: rate limits and Turnstile must key on the real client IP. */
export async function GET(request: Request) {
  const headers = request.headers;

  return NextResponse.json({
    "x-forwarded-for": headers.get("x-forwarded-for"),
    "x-real-ip": headers.get("x-real-ip"),
    "x-forwarded-host": headers.get("x-forwarded-host"),
    "x-forwarded-proto": headers.get("x-forwarded-proto"),
    "cf-connecting-ip": headers.get("cf-connecting-ip"),
    "user-agent": headers.get("user-agent"),
  });
}
