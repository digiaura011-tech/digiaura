import { NextResponse } from "next/server";
import {
  DOWNLOAD_STATUS,
  requestDownloadCore,
  type DownloadFailureReason,
} from "@/lib/download";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * `GET /api/download/[orderId]` — the single download code path (FR-9, T5.4).
 *
 *  - Authorize: owning session **or** the raw token from the E3 link (SHA-256
 *    compared in constant time against `orders.download_token_hash`).
 *  - Mint a **60-second** signed URL for the private `products` bucket and
 *    answer with a **302** — file bytes never transit the Node process
 *    (FR-9.5: Hostinger 120 s timeout / 1 GB RAM).
 *  - Every response carries `Referrer-Policy: no-referrer` so the signed URL
 *    (which is the capability) is never leaked through a Referer header.
 *  - Never cached; failures are plain-text with the matching status.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RESPONSE_HEADERS: Record<string, string> = {
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

const FAILURE_MESSAGES: Record<DownloadFailureReason, string> = {
  not_found: "This order could not be found.",
  unauthorized: "Sign in to your account to download this file.",
  forbidden: "This download link is not valid for this order.",
  not_approved: "This order is not approved yet.",
  token_revoked: "This download link has been revoked.",
  token_expired: "This download link has expired. Sign in to your account to download again.",
  download_limit: "This download link has reached its download limit.",
  no_file: "The file for this product is not available yet.",
  signed_url_failed: "The download could not be prepared. Please try again.",
};

async function sessionUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error) return null;
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

function textResponse(message: string, status: number): NextResponse {
  return new NextResponse(message, {
    status,
    headers: { ...RESPONSE_HEADERS, "content-type": "text/plain; charset=utf-8" },
  });
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await ctx.params;
  const token = new URL(request.url).searchParams.get("token");

  let userId: string | null = null;
  if (!token) userId = await sessionUserId();

  let result;
  try {
    const admin = createAdminClient();
    result = await requestDownloadCore({ admin, orderId, token, userId });
  } catch (error) {
    console.error(
      `[download] unexpected failure: ${error instanceof Error ? error.message : String(error)}`,
    );
    return textResponse(FAILURE_MESSAGES.signed_url_failed, 500);
  }

  if (!result.ok) {
    return textResponse(FAILURE_MESSAGES[result.reason], DOWNLOAD_STATUS[result.reason]);
  }

  return NextResponse.redirect(result.url, {
    status: 302,
    headers: RESPONSE_HEADERS,
  });
}
