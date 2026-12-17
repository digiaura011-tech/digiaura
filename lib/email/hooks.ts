/**
 * Checkout email hooks (M3 stubs for E0 / E1 / E2 and the E3 / E4 retry hook).
 *
 * M4 replaces `deliverEmailStub` with the Resend client + branded templates
 * (lib/email/resend.ts, lib/email/templates/). Until then:
 *  - EMAIL_DEV_MODE=true  -> logs the full payload (including the OTP code, for
 *    local development only — production rejects EMAIL_DEV_MODE=true in lib/env.ts)
 *  - EMAIL_DEV_MODE=false -> logs metadata only and reports success, so CI smoke
 *    and integration runs can complete the flow with stub emails.
 *
 * No server-only imports: integration tests import this module under tsx.
 */

export type EmailDeliveryResult = { ok: boolean; error?: string };

export type OtpEmail = {
  kind: "E0";
  to: string;
  code: string;
  expiresMinutes: number;
  orderId: string;
};

export type OrderReceivedEmail = {
  kind: "E1";
  to: string;
  orderId: string;
  orderNo: string;
  productTitle: string;
  amountUsd: number;
};

export type AdminOrderAlertEmail = {
  kind: "E2";
  to: string[];
  orderId: string;
  orderNo: string;
  productTitle: string;
  amountUsd: number;
  customerName: string;
  customerEmail: string;
  adminUrl: string;
};

export type DeliveryEmail = {
  kind: "E3" | "E4";
  to: string;
  orderId: string;
  orderNo: string;
  productTitle: string;
  rejectionReason?: string | null;
  downloadUrl?: string;
};

export type EmailPayload =
  | OtpEmail
  | OrderReceivedEmail
  | AdminOrderAlertEmail
  | DeliveryEmail;

export type EmailSender = (payload: EmailPayload) => Promise<EmailDeliveryResult>;

function recipientLabel(to: string | string[]): string {
  return Array.isArray(to) ? to.join(",") : to;
}

/**
 * Stub sender used until M4. Never throws: delivery failures are reported via
 * `{ ok: false, error }` so callers can compensate/log without crashing.
 */
export const deliverEmailStub: EmailSender = async (payload) => {
  try {
    if (process.env.EMAIL_DEV_MODE === "true") {
      console.info(`[email:dev] ${JSON.stringify(payload)}`);
    } else {
      console.info(
        `[email:stub] kind=${payload.kind} to=${recipientLabel(payload.to)} orderId=${payload.orderId}`,
      );
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
};
