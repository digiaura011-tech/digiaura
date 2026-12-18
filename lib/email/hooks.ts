/**
 * Checkout email hooks (E0 / E1 / E2 and the E3 / E4 retry hook).
 *
 * M4: production sends go through `createResendSender` in `lib/email/resend.ts`
 * (Resend API + branded templates in `lib/email/templates/`), which is the
 * default sender of the checkout/OTP/hourly cores. This module keeps the
 * payload/sender types plus `deliverEmailStub` for tests:
 *  - EMAIL_DEV_MODE=true  -> the Resend sender logs the full payload (including
 *    the OTP code, local development only — production rejects EMAIL_DEV_MODE=true)
 *  - deliverEmailStub     -> logs metadata only and reports success, so a test
 *    can complete a flow without any network call.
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
 * Always-successful metadata-only sender for tests and non-production flows.
 * Never throws: delivery failures are reported via `{ ok: false, error }` so
 * callers can compensate/log without crashing.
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
