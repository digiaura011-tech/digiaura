/**
 * Cloudflare Turnstile server-side verification (FR-4.7, T3.8).
 * Fail-closed: any network error, non-200 response or missing token is a
 * failed verification. `fetchImpl` is injectable for unit/integration tests.
 */

export const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const TURNSTILE_TIMEOUT_MS = 8000;

export type TurnstileVerification = {
  ok: boolean;
  errorCodes?: string[];
};

export async function verifyTurnstile(params: {
  token: string;
  secretKey: string;
  remoteIp?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<TurnstileVerification> {
  const {
    token,
    secretKey,
    remoteIp,
    fetchImpl = fetch,
    timeoutMs = TURNSTILE_TIMEOUT_MS,
  } = params;

  if (!token || !secretKey) {
    return { ok: false, errorCodes: ["missing-input"] };
  }

  const form = new URLSearchParams();
  form.set("secret", secretKey);
  form.set("response", token);
  if (remoteIp && remoteIp !== "unknown") form.set("remoteip", remoteIp);

  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false, errorCodes: [`http-${response.status}`] };
    }
    const data = (await response.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };
    return {
      ok: data.success === true,
      errorCodes: Array.isArray(data["error-codes"]) ? data["error-codes"] : undefined,
    };
  } catch {
    return { ok: false, errorCodes: ["verification-unavailable"] };
  }
}
