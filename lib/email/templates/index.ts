/**
 * Branded email templates E0–E4 (FR-7.1, T4.2/T4.3).
 *
 * - one consistent layout: DG AURA header, content blocks, support footer
 * - a plain-text fallback mirrors every HTML block (FR-7.1)
 * - every interpolated value is HTML-escaped (S7 / FR-8.8)
 * - E1 carries the single approved 24-hour wording (FR-7.2, `DELIVERY_WORDING`)
 * - E3 makes **no timing claim** (FR-7.2); when the raw download token is not
 *   available (hourly E3 retry stores only the token hash) the link falls back
 *   to `/account`, where the signed-in owner can download through the same
 *   `/api/download/[orderId]` route (FR-5.4 / FR-9.1)
 *
 * No server-only imports: unit tests render these templates directly.
 */
import type {
  AdminOrderAlertEmail,
  DeliveryEmail,
  EmailPayload,
  OrderReceivedEmail,
  OtpEmail,
} from "@/lib/email/hooks";
import { DELIVERY_WORDING, SITE_NAME, SUPPORT_EMAIL, formatUsdExact } from "@/lib/site";

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

const SITE_HREF = "https://digiaura.digital";

/** HTML-escape every interpolated value (S7). */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function p(text: string): string {
  return `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#27272a;">${escapeHtml(text)}</p>`;
}

function note(text: string): string {
  return `<p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#71717a;">${escapeHtml(text)}</p>`;
}

function rows(entries: Array<[string, string]>): string {
  const body = entries
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;font-size:13px;color:#71717a;vertical-align:top;">${escapeHtml(label)}</td>` +
        `<td style="padding:6px 0;font-size:13px;color:#18181b;vertical-align:top;">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  return `<table style="width:100%;border-collapse:collapse;margin:0 0 16px;">${body}</table>`;
}

function button(href: string, label: string): string {
  return (
    `<p style="margin:0 0 16px;">` +
    `<a href="${escapeHtml(href)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;` +
    `padding:12px 20px;border-radius:8px;font-size:14px;font-weight:bold;">${escapeHtml(label)}</a></p>`
  );
}

function page(heading: string, blocks: string[]): string {
  return [
    "<!doctype html>",
    '<html lang="en"><body style="margin:0;padding:24px;background:#f4f4f5;',
    'font-family:Arial,Helvetica,sans-serif;color:#18181b;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;',
    'border-radius:12px;overflow:hidden;">',
    `<div style="background:#18181b;color:#ffffff;padding:16px 24px;font-size:18px;font-weight:bold;letter-spacing:2px;">${SITE_NAME}</div>`,
    '<div style="padding:24px;">',
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.4;">${escapeHtml(heading)}</h1>`,
    ...blocks,
    "</div>",
    '<div style="padding:16px 24px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;line-height:1.6;">',
    `${SITE_NAME} &middot; <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#52525b;">${escapeHtml(SUPPORT_EMAIL)}</a>`,
    ` &middot; <a href="${SITE_HREF}" style="color:#52525b;">digiaura.digital</a><br>`,
    `You received this message because you have an order or account with ${SITE_NAME}.`,
    ` Questions? Reply to this email or contact <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#52525b;">${escapeHtml(SUPPORT_EMAIL)}</a>.`,
    "</div></div></body></html>",
  ].join("\n");
}

function textBlock(lines: string[]): string {
  return [`${SITE_NAME}`, "=".repeat(SITE_NAME.length), "", ...lines].join("\n");
}

// ── E0 — checkout OTP ────────────────────────────────────────────────────────
function renderE0(payload: OtpEmail): RenderedEmail {
  return {
    subject: `Your ${SITE_NAME} verification code`,
    html: page("Verify your email", [
      p("Enter this code to continue your checkout:"),
      `<p style="margin:0 0 16px;font-size:32px;font-weight:bold;letter-spacing:8px;color:#18181b;">${escapeHtml(payload.code)}</p>`,
      p(`It expires in ${payload.expiresMinutes} minutes and can be used once.`),
      note("If you did not request this code, you can safely ignore this email."),
    ]),
    text: textBlock([
      "Verify your email to continue your checkout.",
      "",
      `Code: ${payload.code}`,
      "",
      `It expires in ${payload.expiresMinutes} minutes and can be used once.`,
      "If you did not request this code, you can safely ignore this email.",
    ]),
  };
}

// ── E1 — order received (customer) ───────────────────────────────────────────
function renderE1(payload: OrderReceivedEmail): RenderedEmail {
  return {
    subject: `Order received — ${payload.orderNo}`,
    html: page("We received your order", [
      p("Thanks — your order is now in our review queue."),
      rows([
        ["Order reference", payload.orderNo],
        ["Product", payload.productTitle],
        ["Amount", formatUsdExact(payload.amountUsd)],
      ]),
      p(DELIVERY_WORDING),
      p("We will review your payment and email your download link as soon as it is approved."),
    ]),
    text: textBlock([
      "We received your order.",
      "",
      `Order reference: ${payload.orderNo}`,
      `Product: ${payload.productTitle}`,
      `Amount: ${formatUsdExact(payload.amountUsd)}`,
      "",
      DELIVERY_WORDING,
      "",
      "We will review your payment and email your download link as soon as it is approved.",
    ]),
  };
}

// ── E2 — new order alert (admin) ─────────────────────────────────────────────
function renderE2(payload: AdminOrderAlertEmail): RenderedEmail {
  return {
    subject: `New order ${payload.orderNo} — ${payload.productTitle}`,
    html: page("New payment to review", [
      p("A customer submitted payment proof and is waiting for review."),
      rows([
        ["Order reference", payload.orderNo],
        ["Product", payload.productTitle],
        ["Amount", formatUsdExact(payload.amountUsd)],
        ["Customer", payload.customerName],
        ["Email", payload.customerEmail],
      ]),
      button(payload.adminUrl, "Open order in admin"),
      note("Admin links require an admin account with MFA (AAL2)."),
    ]),
    text: textBlock([
      "A customer submitted payment proof and is waiting for review.",
      "",
      `Order reference: ${payload.orderNo}`,
      `Product: ${payload.productTitle}`,
      `Amount: ${formatUsdExact(payload.amountUsd)}`,
      `Customer: ${payload.customerName}`,
      `Email: ${payload.customerEmail}`,
      "",
      `Open in admin: ${payload.adminUrl}`,
      "Admin links require an admin account with MFA (AAL2).",
    ]),
  };
}

// ── E3 — payment approved + download (customer) ──────────────────────────────
function renderE3(payload: DeliveryEmail): RenderedEmail {
  const htmlBlocks = [
    p("Your payment has been approved — your download is ready."),
    rows([
      ["Order reference", payload.orderNo],
      ["Product", payload.productTitle],
    ]),
  ];
  const textLines = [
    "Your payment has been approved — your download is ready.",
    "",
    `Order reference: ${payload.orderNo}`,
    `Product: ${payload.productTitle}`,
    "",
  ];

  if (payload.downloadUrl) {
    htmlBlocks.push(button(payload.downloadUrl, `Download ${payload.productTitle}`));
    htmlBlocks.push(note("You can always find this download in your account."));
    textLines.push(`Download: ${payload.downloadUrl}`, "You can always find this download in your account.");
  } else {
    // Hourly retry path: only the token hash is stored, so point at the account
    // area where the signed-in owner downloads through the same route (FR-5.4).
    htmlBlocks.push(button(`${SITE_HREF}/account`, "Open your account"));
    htmlBlocks.push(note("Sign in with your account email and password to download your file."));
    textLines.push(`Open your account: ${SITE_HREF}/account`, "Sign in to download your file.");
  }

  htmlBlocks.push(note(`Questions? Reply to this email or contact ${SUPPORT_EMAIL}.`));
  textLines.push("", `Questions? Reply to this email or contact ${SUPPORT_EMAIL}.`);

  return {
    subject: `Order ${payload.orderNo} approved — download ready`,
    html: page("Payment approved", htmlBlocks),
    text: textBlock(textLines),
  };
}

// ── E4 — payment rejected (customer) ─────────────────────────────────────────
function renderE4(payload: DeliveryEmail): RenderedEmail {
  const reason = payload.rejectionReason?.trim() || "No reason was recorded — please contact support.";
  return {
    subject: `Update on your order ${payload.orderNo}`,
    html: page("We could not approve this payment", [
      p("We reviewed your submission and could not approve it."),
      rows([
        ["Order reference", payload.orderNo],
        ["Product", payload.productTitle],
      ]),
      p(`Reason: ${reason}`),
      p("You can order again with a corrected transaction reference, or contact support if you think this is a mistake."),
      note(`Support: ${SUPPORT_EMAIL}`),
    ]),
    text: textBlock([
      "We reviewed your submission and could not approve it.",
      "",
      `Order reference: ${payload.orderNo}`,
      `Product: ${payload.productTitle}`,
      `Reason: ${reason}`,
      "",
      "You can order again with a corrected transaction reference, or contact support if you think this is a mistake.",
      `Support: ${SUPPORT_EMAIL}`,
    ]),
  };
}

/** Render any E0–E4 payload to `{ subject, html, text }` (FR-7.1). */
export function renderEmail(payload: EmailPayload): RenderedEmail {
  switch (payload.kind) {
    case "E0":
      return renderE0(payload);
    case "E1":
      return renderE1(payload);
    case "E2":
      return renderE2(payload);
    case "E3":
      return renderE3(payload);
    case "E4":
      return renderE4(payload);
  }
}
