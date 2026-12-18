import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminOrderAlertEmail,
  DeliveryEmail,
  OtpEmail,
  OrderReceivedEmail,
} from "@/lib/email/hooks";
import { deliverEmailStub } from "@/lib/email/hooks";
import {
  createResendSender,
  EMAIL_DAILY_LIMIT,
  EMAIL_QUOTA_ALERT_AT,
} from "@/lib/email/resend";
import { escapeHtml, renderEmail } from "@/lib/email/templates";

const ORDER_NO = "DGA-2026-00042";
const ORDER_ID = "11111111-2222-3333-4444-555555555555";

const otp: OtpEmail = {
  kind: "E0",
  to: "customer@example.test",
  code: "483920",
  expiresMinutes: 10,
  orderId: ORDER_ID,
};

const e1: OrderReceivedEmail = {
  kind: "E1",
  to: "customer@example.test",
  orderId: ORDER_ID,
  orderNo: ORDER_NO,
  productTitle: 'Bundle <script>alert("x")</script>',
  amountUsd: 79,
};

const e2: AdminOrderAlertEmail = {
  kind: "E2",
  to: ["admin@example.test", "ops@example.test"],
  orderId: ORDER_ID,
  orderNo: ORDER_NO,
  productTitle: "Bundle",
  amountUsd: 79,
  customerName: 'Eve "X" <hacker>',
  customerEmail: "eve@example.test",
  adminUrl: `https://digiaura.digital/admin/orders/${ORDER_ID}`,
};

const e3: DeliveryEmail = {
  kind: "E3",
  to: "customer@example.test",
  orderId: ORDER_ID,
  orderNo: ORDER_NO,
  productTitle: "Bundle",
  downloadUrl: `https://digiaura.digital/api/download/${ORDER_ID}?token=abc123`,
};

const e4: DeliveryEmail = {
  kind: "E4",
  to: "customer@example.test",
  orderId: ORDER_ID,
  orderNo: ORDER_NO,
  productTitle: "Bundle",
  rejectionReason: "Duplicate <b>transaction</b> reference",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("email templates (FR-7.1, T4.2/T4.3)", () => {
  it("escapeHtml escapes every HTML metacharacter", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });

  it("every template renders subject + html + text with the branded header and footer", () => {
    for (const payload of [otp, e1, e2, e3, e4] as const) {
      const rendered = renderEmail(payload);
      expect(rendered.subject.length).toBeGreaterThan(0);
      expect(rendered.html).toContain("DG AURA");
      expect(rendered.html).toContain("digiaura011@gmail.com");
      expect(rendered.html).toContain("<!doctype html>");
      expect(rendered.text).toContain("DG AURA");
      expect(rendered.text.length).toBeGreaterThan(20);
    }
  });

  it("E0 shows the code and the 10-minute expiry", () => {
    const rendered = renderEmail(otp);
    expect(rendered.subject).toContain("verification code");
    expect(rendered.html).toContain("483920");
    expect(rendered.html).toContain("10 minutes");
    expect(rendered.text).toContain("Code: 483920");
  });

  it("E1 carries the order reference, exact USD and the single 24-hour wording", () => {
    const rendered = renderEmail(e1);
    expect(rendered.subject).toContain(ORDER_NO);
    expect(rendered.html).toContain(ORDER_NO);
    expect(rendered.html).toContain("Delivery within 24 hours of your order.");
    expect(rendered.html).toContain("$79.00");
    expect(rendered.text).toContain("Delivery within 24 hours of your order.");
    expect(rendered.text).toContain("$79.00");
    // S7: interpolated product title is escaped in both views.
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("&lt;script&gt;");
    expect(rendered.text).toContain("<script>");
  });

  it("E2 escapes customer fields and links straight to the admin order", () => {
    const rendered = renderEmail(e2);
    expect(rendered.subject).toContain(ORDER_NO);
    expect(rendered.html).toContain(`https://digiaura.digital/admin/orders/${ORDER_ID}`);
    expect(rendered.html).not.toContain("<hacker>");
    expect(rendered.html).toContain("&lt;hacker&gt;");
    expect(rendered.text).toContain(`Open in admin: https://digiaura.digital/admin/orders/${ORDER_ID}`);
  });

  it("E3 links the download and makes no timing claim (FR-7.2)", () => {
    const rendered = renderEmail(e3);
    expect(rendered.html).toContain(
      `https://digiaura.digital/api/download/${ORDER_ID}?token=abc123`,
    );
    expect(rendered.html).not.toContain("24 hours");
    expect(rendered.text).not.toContain("24 hours");
    expect(rendered.text).toContain(`Download: https://digiaura.digital/api/download/${ORDER_ID}?token=abc123`);
  });

  it("E3 without a raw token falls back to the account area (hourly retry path)", () => {
    const rendered = renderEmail({ ...e3, downloadUrl: undefined });
    expect(rendered.html).toContain("https://digiaura.digital/account");
    expect(rendered.text).toContain("https://digiaura.digital/account");
    expect(rendered.html).not.toContain("24 hours");
  });

  it("E4 shows the rejection reason, escaped, with guidance", () => {
    const rendered = renderEmail(e4);
    expect(rendered.html).toContain(ORDER_NO);
    expect(rendered.html).toContain("Duplicate &lt;b&gt;transaction&lt;/b&gt; reference");
    expect(rendered.html).not.toContain("<b>transaction</b>");
    expect(rendered.text).toContain("Duplicate <b>transaction</b> reference");
    expect(rendered.text).toContain("order again");
  });

  it("E4 without a reason still renders a support fallback", () => {
    const rendered = renderEmail({ ...e4, rejectionReason: null });
    expect(rendered.html).toContain("No reason was recorded");
    expect(rendered.text).toContain("No reason was recorded");
  });
});

describe("Resend client (T4.1, T4.5)", () => {
  function transportRecording() {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const transport = async (url: string, init: RequestInit): Promise<Response> => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
    };
    return { calls, transport };
  }

  function quotaClient(allowed: boolean, remaining: number): SupabaseClient {
    return {
      rpc: async () => ({
        data: { allowed, remaining, reset_at: new Date().toISOString() },
        error: null,
      }),
    } as unknown as SupabaseClient;
  }

  it("sends a rendered template with the API key, from, recipients and both views", async () => {
    const { calls, transport } = transportRecording();
    const sender = createResendSender({
      transport,
      env: { apiKey: "re_test_key", from: "DG AURA <orders@digiaura.digital>", devMode: false },
    });

    const result = await sender(e1);
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.resend.com/emails");

    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(String(calls[0].init.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    expect(body.from).toContain("orders@digiaura.digital");
    expect(body.to).toEqual(["customer@example.test"]);
    expect(body.subject).toContain(ORDER_NO);
    expect(body.html).toContain("Delivery within 24 hours of your order.");
    expect(body.text).toContain(ORDER_NO);
  });

  it("sends to every admin recipient for E2", async () => {
    const { calls, transport } = transportRecording();
    const sender = createResendSender({
      transport,
      env: { apiKey: "re_test_key", devMode: false },
    });
    const result = await sender(e2);
    expect(result.ok).toBe(true);
    const body = JSON.parse(String(calls[0].init.body)) as { to: string[] };
    expect(body.to).toEqual(["admin@example.test", "ops@example.test"]);
  });

  it("reports an HTTP error from Resend without throwing", async () => {
    const transport = async (): Promise<Response> =>
      new Response(JSON.stringify({ message: "API key is invalid" }), { status: 401 });
    const sender = createResendSender({
      transport,
      env: { apiKey: "re_bad_key", devMode: false },
    });
    const result = await sender(e1);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("resend 401");
    expect(result.error).toContain("API key is invalid");
  });

  it("reports a transport exception without throwing", async () => {
    const transport = async (): Promise<Response> => {
      throw new Error("network down");
    };
    const sender = createResendSender({
      transport,
      env: { apiKey: "re_test_key", devMode: false },
    });
    const result = await sender(e1);
    expect(result.ok).toBe(false);
    expect(result.error).toBe("network down");
  });

  it("dev mode logs the full payload (incl. OTP code) and sends nothing", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { calls, transport } = transportRecording();
    const sender = createResendSender({ transport, env: { devMode: true } });

    const result = await sender(otp);
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
    const logged = vi.mocked(console.info).mock.calls.map((args) => String(args[0])).join("\n");
    expect(logged).toContain("[email:dev]");
    expect(logged).toContain("483920");
  });

  it("fails cleanly when no API key is configured outside dev mode", async () => {
    vi.stubEnv("EMAIL_DEV_MODE", "");
    vi.stubEnv("RESEND_API_KEY", "");
    const { calls, transport } = transportRecording();
    const sender = createResendSender({ transport });
    const result = await sender(e1);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("RESEND_API_KEY");
    expect(calls).toHaveLength(0);
  });

  it("counts and logs the daily quota, warning at the 70% runbook threshold", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { transport } = transportRecording();
    const sender = createResendSender({
      transport,
      client: quotaClient(true, EMAIL_DAILY_LIMIT - EMAIL_QUOTA_ALERT_AT - 1),
      env: { apiKey: "re_test_key", devMode: false },
    });

    const result = await sender(e1);
    expect(result.ok).toBe(true);
    const info = vi.mocked(console.info).mock.calls.map((args) => String(args[0])).join("\n");
    expect(info).toContain("[email:quota]");
    expect(info).toContain(`sent=${EMAIL_QUOTA_ALERT_AT + 1}/${EMAIL_DAILY_LIMIT}`);
    const warn = vi.mocked(console.warn).mock.calls.map((args) => String(args[0])).join("\n");
    expect(warn).toContain("docs/ops-runbook.md");
  });

  it("blocks sends past the daily quota instead of calling Resend", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls, transport } = transportRecording();
    const sender = createResendSender({
      transport,
      client: quotaClient(false, 0),
      env: { apiKey: "re_test_key", devMode: false },
    });

    const result = await sender(e1);
    expect(result.ok).toBe(false);
    expect(result.error).toContain(`daily email quota reached (${EMAIL_DAILY_LIMIT}/day)`);
    expect(calls).toHaveLength(0);
    expect(vi.mocked(console.warn).mock.calls.some((args) => String(args[0]).includes("[email:quota]"))).toBe(
      true,
    );
  });

  it("allows the send when the durable counter is unavailable (best-effort)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingClient = {
      rpc: async () => ({ data: null, error: { message: "connection refused" } }),
    } as unknown as SupabaseClient;
    const { calls, transport } = transportRecording();
    const sender = createResendSender({
      transport,
      client: failingClient,
      env: { apiKey: "re_test_key", devMode: false },
    });

    const result = await sender(e1);
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(
      vi.mocked(console.error).mock.calls.some((args) => String(args[0]).includes("[email:quota]")),
    ).toBe(true);
  });
});

describe("deliverEmailStub (test sender)", () => {
  it("always succeeds and logs metadata only", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const result = await deliverEmailStub(e1);
    expect(result).toEqual({ ok: true });
    const logged = vi.mocked(console.info).mock.calls.map((args) => String(args[0])).join("\n");
    expect(logged).toContain("[email:stub]");
    expect(logged).toContain("kind=E1");
  });
});
