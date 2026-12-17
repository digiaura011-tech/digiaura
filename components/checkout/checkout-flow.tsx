"use client";

import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  mintProofUploadUrl,
  requestOtp,
  startOrder,
  submitCheckout,
} from "@/actions/checkout";
import { ProductCover } from "@/components/product-cover";
import { createClient } from "@/lib/supabase/client";
import { DELIVERY_WORDING, formatUsdExact } from "@/lib/site";
import { publicStorageUrl } from "@/lib/storage";
import {
  checkoutContactSchema,
  checkoutSubmitSchema,
  flattenFieldErrors,
} from "@/lib/validation/checkout";

export type CheckoutProductSummary = {
  slug: string;
  title: string;
  priceUsd: number;
  coverImagePath: string | null;
  subcategoryName: string;
  rootCategoryName: string;
};

export type CheckoutPaymentMethod = {
  id: string;
  name: string;
  instructions: string;
  logoPath: string | null;
};

export type CheckoutCustomer = {
  loggedIn: boolean;
  email: string;
  fullName: string;
  phone: string;
};

type CheckoutFlowProps = {
  product: CheckoutProductSummary;
  paymentMethods: CheckoutPaymentMethod[];
  customer: CheckoutCustomer;
  turnstileSiteKey: string;
  supportEmail: string;
};

type StartedOrder = {
  orderId: string;
  orderNo: string;
  productTitle: string;
  amountUsd: number;
};

type UploadState = {
  status: "idle" | "uploading" | "ready" | "error";
  path: string | null;
  previewUrl: string | null;
  fileName: string | null;
  error: string | null;
};

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const CLIENT_IMAGE_TYPES: Record<string, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function extractIban(text: string): string | null {
  const labelled = /IBAN[^A-Za-z0-9]*([A-Z]{2}\d{2}[A-Z0-9 ]{10,34})/i.exec(text);
  if (labelled?.[1]) return labelled[1].trim();
  const generic = /\b([A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?)\b/.exec(text);
  return generic?.[1]?.trim() ?? null;
}

const inputBaseClass =
  "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10 disabled:bg-stone-100 disabled:text-stone-500";

export function CheckoutFlow({
  product,
  paymentMethods,
  customer,
  turnstileSiteKey,
  supportEmail,
}: CheckoutFlowProps) {
  const hasPaymentMethods = paymentMethods.length > 0;

  // ── Stage 1: startOrder once after mount (never during render) ──────────
  const [order, setOrder] = useState<StartedOrder | null>(null);
  const [startState, setStartState] = useState<"starting" | "ready" | "error">("starting");
  const [startError, setStartError] = useState<string | null>(null);
  const [startAttempt, setStartAttempt] = useState(0);

  useEffect(() => {
    if (!hasPaymentMethods) return;
    let cancelled = false;
    startOrder({ slug: product.slug })
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setOrder({
            orderId: result.orderId,
            orderNo: result.orderNo,
            productTitle: result.productTitle,
            amountUsd: result.amountUsd,
          });
          setStartState("ready");
        } else {
          setStartState("error");
          setStartError(result.message);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStartState("error");
        setStartError("Something went wrong. Please try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [hasPaymentMethods, product.slug, startAttempt]);

  // ── Section B state ─────────────────────────────────────────────────────
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    paymentMethods[0]?.id ?? "",
  );
  const selectedMethod = useMemo(
    () => paymentMethods.find((method) => method.id === selectedMethodId) ?? null,
    [paymentMethods, selectedMethodId],
  );
  const selectedIban = useMemo(
    () => (selectedMethod ? extractIban(selectedMethod.instructions) : null),
    [selectedMethod],
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  }, []);

  // ── Section C form state ────────────────────────────────────────────────
  const [fullName, setFullName] = useState(customer.fullName);
  const [email, setEmail] = useState(customer.email);
  const [phone, setPhone] = useState(customer.phone);
  const [password, setPassword] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [otp, setOtp] = useState("");
  const [terms, setTerms] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const effectiveEmail = customer.loggedIn ? customer.email : email;

  // ── Screenshot upload (T3.5) ────────────────────────────────────────────
  const [upload, setUpload] = useState<UploadState>({
    status: "idle",
    path: null,
    previewUrl: null,
    fileName: null,
    error: null,
  });
  const previewUrlRef = useRef<string | null>(null);
  const uploadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0] ?? null;
      const seq = uploadSeqRef.current + 1;
      uploadSeqRef.current = seq;

      if (!file) {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setUpload({ status: "idle", path: null, previewUrl: null, fileName: null, error: null });
        return;
      }

      setFieldErrors((current) => {
        if (!("screenshotPath" in current)) return current;
        const next = { ...current };
        delete next.screenshotPath;
        return next;
      });

      const ext = CLIENT_IMAGE_TYPES[file.type];
      if (!ext) {
        setUpload({
          status: "error",
          path: null,
          previewUrl: null,
          fileName: file.name,
          error: "Upload a JPG, PNG or WebP image.",
        });
        return;
      }
      if (file.size > MAX_SCREENSHOT_BYTES) {
        setUpload({
          status: "error",
          path: null,
          previewUrl: null,
          fileName: file.name,
          error: "The payment screenshot must be 5 MB or smaller.",
        });
        return;
      }
      if (file.size === 0) {
        setUpload({
          status: "error",
          path: null,
          previewUrl: null,
          fileName: file.name,
          error: "The selected file is empty. Please choose another image.",
        });
        return;
      }
      if (!order) {
        setUpload({
          status: "error",
          path: null,
          previewUrl: null,
          fileName: file.name,
          error: "Your order is still being prepared. Please wait a moment and try again.",
        });
        return;
      }

      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const previewUrl = URL.createObjectURL(file);
      previewUrlRef.current = previewUrl;
      setUpload({
        status: "uploading",
        path: null,
        previewUrl,
        fileName: file.name,
        error: null,
      });

      try {
        const minted = await mintProofUploadUrl({ orderId: order.orderId, ext });
        if (uploadSeqRef.current !== seq) return;
        if (!minted.ok) {
          setUpload({
            status: "error",
            path: null,
            previewUrl,
            fileName: file.name,
            error: minted.message,
          });
          return;
        }

        const supabase = createClient();
        const uploaded = await supabase.storage
          .from("payment-proofs")
          .uploadToSignedUrl(minted.path, minted.token, file, { contentType: file.type });
        if (uploadSeqRef.current !== seq) return;
        if (uploaded.error) {
          setUpload({
            status: "error",
            path: null,
            previewUrl,
            fileName: file.name,
            error: "Upload failed. Please try again.",
          });
          return;
        }

        setUpload({
          status: "ready",
          path: minted.path,
          previewUrl,
          fileName: file.name,
          error: null,
        });
      } catch {
        if (uploadSeqRef.current !== seq) return;
        setUpload({
          status: "error",
          path: null,
          previewUrl,
          fileName: file.name,
          error: "Upload failed. Please try again.",
        });
      }
    },
    [order],
  );

  // ── OTP request (T3.6) ──────────────────────────────────────────────────
  const [otpSending, setOtpSending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  const handleSendOtp = useCallback(async () => {
    if (otpSending) return;
    setOtpMessage(null);
    setOtpError(null);

    const contact = checkoutContactSchema.safeParse({
      fullName,
      email: customer.loggedIn ? customer.email : email,
      phone,
    });
    if (!contact.success) {
      setFieldErrors((current) => ({
        ...current,
        ...flattenFieldErrors(contact.error),
      }));
      setOtpError("Please complete your name, email and phone number first.");
      return;
    }
    if (!order) {
      setOtpError("Your order is still being prepared. Please wait a moment and try again.");
      return;
    }

    setOtpSending(true);
    try {
      const result = await requestOtp({
        orderId: order.orderId,
        fullName: contact.data.fullName,
        email: contact.data.email,
        phone: contact.data.phone,
      });
      if (result.ok) {
        setOtpSent(true);
        setOtpMessage(
          `Verification code sent to ${contact.data.email}. It expires in 10 minutes.`,
        );
      } else {
        if (result.fieldErrors) {
          setFieldErrors((current) => ({ ...current, ...result.fieldErrors }));
        }
        setOtpError(result.message);
      }
    } catch {
      setOtpError("We could not send the verification code. Please try again.");
    } finally {
      setOtpSending(false);
    }
  }, [customer.loggedIn, customer.email, email, fullName, order, otpSending, phone]);

  // ── Turnstile (explicit render, interaction-only) ───────────────────────
  const [turnstileLoaded, setTurnstileLoaded] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      !turnstileLoaded ||
      !turnstileSiteKey ||
      startState !== "ready" ||
      turnstileWidgetRef.current !== null
    ) {
      return;
    }
    const container = turnstileContainerRef.current;
    const turnstile = window.turnstile;
    if (!container || !turnstile) return;

    turnstileWidgetRef.current = turnstile.render(container, {
      sitekey: turnstileSiteKey,
      appearance: "interaction-only",
      callback: (token: string) => setTurnstileToken(token),
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
    });
  }, [turnstileLoaded, turnstileSiteKey, startState]);

  useEffect(() => {
    return () => {
      const widgetId = turnstileWidgetRef.current;
      if (widgetId && typeof window !== "undefined" && window.turnstile) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // Widget may already be gone.
        }
      }
      turnstileWidgetRef.current = null;
    };
  }, []);

  const resetTurnstile = useCallback(() => {
    setTurnstileToken("");
    const widgetId = turnstileWidgetRef.current;
    if (widgetId && typeof window !== "undefined" && window.turnstile) {
      try {
        window.turnstile.reset(widgetId);
      } catch {
        // Ignore reset errors; the server will ask for a fresh token if needed.
      }
    }
  }, []);

  // ── Submit (T3.9) ───────────────────────────────────────────────────────
  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (submitting) return;
      setSubmitError(null);

      if (!order) {
        setSubmitError("Your order is not ready yet. Please wait a moment and try again.");
        return;
      }

      const clientCheck = checkoutSubmitSchema.safeParse({
        fullName,
        email: customer.loggedIn ? customer.email : email,
        phone,
        password,
        transactionId,
        paymentMethodId: selectedMethodId,
        screenshotPath: upload.path ?? "",
        otp,
        turnstileToken,
        terms,
      });
      if (!clientCheck.success) {
        setFieldErrors(flattenFieldErrors(clientCheck.error));
        setSubmitError("Please correct the highlighted fields and try again.");
        return;
      }

      setFieldErrors({});
      setSubmitting(true);
      try {
        const result = await submitCheckout({
          ...clientCheck.data,
          orderId: order.orderId,
        });
        if (result.ok) {
          window.location.assign(result.redirect || "/account");
          return;
        }
        setSubmitError(result.message);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        resetTurnstile();
        setSubmitting(false);
      } catch {
        setSubmitError("Something went wrong. Please try again.");
        resetTurnstile();
        setSubmitting(false);
      }
    },
    [
      customer.email,
      customer.loggedIn,
      email,
      fullName,
      order,
      otp,
      password,
      phone,
      resetTurnstile,
      selectedMethodId,
      submitting,
      terms,
      transactionId,
      turnstileToken,
      upload.path,
    ],
  );

  // ── Derived display values ──────────────────────────────────────────────
  const displayAmountUsd = order ? order.amountUsd : product.priceUsd;
  const amountExact = formatUsdExact(displayAmountUsd);
  const exactUsdNotice = `Transfer exactly ${amountExact} USD — your bank must credit the full ${amountExact}. Any sender-side fees are your responsibility.`;
  const referenceNote = order
    ? `Include ${order.orderNo} in your transfer note/reference.`
    : null;

  if (!hasPaymentMethods) {
    return (
      <section
        aria-labelledby="checkout-unavailable-heading"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm leading-relaxed text-stone-800"
      >
        <h2 id="checkout-unavailable-heading" className="text-lg font-semibold text-stone-900">
          Checkout is temporarily unavailable
        </h2>
        <p className="mt-2">
          Payment methods are being configured. Please check back soon, or contact us at{" "}
          <a
            href={`mailto:${supportEmail}`}
            className="font-medium text-stone-900 underline underline-offset-2"
          >
            {supportEmail}
          </a>{" "}
          and we will help you complete your order for {product.title}.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={() => setTurnstileLoaded(true)}
      />

      {/* Section A — Your order */}
      <section
        aria-labelledby="section-a-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 id="section-a-heading" className="text-lg font-bold tracking-tight text-stone-900">
          A. Your order
        </h2>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
          <ProductCover
            path={product.coverImagePath}
            title={product.title}
            sizes="128px"
            className="h-24 w-32 shrink-0 rounded-xl"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {product.rootCategoryName} · {product.subcategoryName}
            </p>
            <h3 className="text-base font-semibold text-stone-900">{product.title}</h3>
            <p className="text-sm text-stone-600">
              Digital download · one product per order
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-2xl font-bold tracking-tight text-stone-900">{amountExact}</p>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">USD</p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Bank-transfer reference
          </p>
          {startState === "starting" ? (
            <p className="mt-1 text-sm text-stone-600" role="status">
              Preparing your order reference…
            </p>
          ) : startState === "error" ? (
            <div className="mt-1 space-y-2">
              <p className="text-sm text-red-700" role="alert">
                {startError ?? "We could not prepare your order. Please try again."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setStartState("starting");
                  setStartError(null);
                  setStartAttempt((attempt) => attempt + 1);
                }}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                Try again
              </button>
            </div>
          ) : order ? (
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <p className="text-sm text-stone-800">
                Include <strong className="font-mono text-base tracking-tight">{order.orderNo}</strong>{" "}
                in your transfer note/reference.
              </p>
              <button
                type="button"
                onClick={() => copyToClipboard(order.orderNo, "reference-a")}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                {copiedKey === "reference-a" ? "Copied" : "Copy reference"}
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Section B — Payment instructions */}
      <section
        aria-labelledby="section-b-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 id="section-b-heading" className="text-lg font-bold tracking-tight text-stone-900">
          B. Payment instructions
        </h2>

        <fieldset className="mt-4">
          <legend className="sr-only">Choose a payment method</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {paymentMethods.map((method) => {
              const checked = method.id === selectedMethodId;
              return (
                <label
                  key={method.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-colors ${
                    checked
                      ? "border-stone-900 bg-stone-50 ring-1 ring-stone-900"
                      : "border-stone-200 bg-white hover:border-stone-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={method.id}
                    checked={checked}
                    onChange={() => setSelectedMethodId(method.id)}
                    className="h-4 w-4 accent-stone-900"
                  />
                  {method.logoPath ? (
                    <Image
                      src={publicStorageUrl("payment-logos", method.logoPath)}
                      alt=""
                      width={40}
                      height={40}
                      unoptimized
                      className="h-10 w-10 rounded-lg border border-stone-200 bg-white object-contain p-1"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-sm font-semibold text-stone-500"
                    >
                      {method.name.trim().charAt(0).toUpperCase() || "P"}
                    </span>
                  )}
                  <span className="text-sm font-semibold text-stone-900">{method.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {fieldErrors.paymentMethodId ? (
          <p className="mt-2 text-xs text-red-700" role="alert">
            {fieldErrors.paymentMethodId}
          </p>
        ) : null}

        {selectedMethod ? (
          <div className="mt-4 space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-stone-900">
                {selectedMethod.name} — transfer details
              </h3>
              <button
                type="button"
                onClick={() => copyToClipboard(selectedMethod.instructions, "instructions")}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                {copiedKey === "instructions" ? "Copied" : "Copy instructions"}
              </button>
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-stone-700">
              {selectedMethod.instructions}
            </p>
            {selectedIban ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  IBAN
                </span>
                <code className="font-mono text-sm text-stone-900">{selectedIban}</code>
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedIban, "iban")}
                  className="ml-auto rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                >
                  {copiedKey === "iban" ? "Copied" : "Copy IBAN"}
                </button>
              </div>
            ) : null}
            {order ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Reference
                </span>
                <code className="font-mono text-sm text-stone-900">{order.orderNo}</code>
                <button
                  type="button"
                  onClick={() => copyToClipboard(order.orderNo, "reference-b")}
                  className="ml-auto rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                >
                  {copiedKey === "reference-b" ? "Copied" : "Copy reference"}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-stone-800">
          <p className="font-semibold text-stone-900">{exactUsdNotice}</p>
          <p>{DELIVERY_WORDING}</p>
          {referenceNote ? <p className="text-stone-700">{referenceNote}</p> : null}
        </div>
      </section>

      {/* Section C — Payment proof + account */}
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-labelledby="section-c-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 id="section-c-heading" className="text-lg font-bold tracking-tight text-stone-900">
          C. Payment proof + account
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          All fields are required. Your email is verified with a 6-digit code before submission.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="fullName" className="block text-sm font-medium text-stone-800">
              Full name
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              maxLength={120}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              aria-invalid={Boolean(fieldErrors.fullName)}
              aria-describedby={fieldErrors.fullName ? "fullName-error" : undefined}
              className={inputBaseClass}
            />
            {fieldErrors.fullName ? (
              <p id="fullName-error" className="text-xs text-red-700">
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-medium text-stone-800">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={effectiveEmail}
              readOnly={customer.loggedIn}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email
                  ? "email-error"
                  : customer.loggedIn
                    ? "email-hint"
                    : undefined
              }
              className={`${inputBaseClass} ${customer.loggedIn ? "bg-stone-100 text-stone-600" : ""}`}
            />
            {customer.loggedIn ? (
              <p id="email-hint" className="text-xs text-stone-500">
                Purchases are linked to your account email.
              </p>
            ) : null}
            {fieldErrors.email ? (
              <p id="email-error" className="text-xs text-red-700">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="phone" className="block text-sm font-medium text-stone-800">
              Phone
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              maxLength={24}
              placeholder="+1 555 010 1234"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
              className={inputBaseClass}
            />
            {fieldErrors.phone ? (
              <p id="phone-error" className="text-xs text-red-700">
                {fieldErrors.phone}
              </p>
            ) : null}
          </div>

          {!customer.loggedIn ? (
            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-medium text-stone-800">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                maxLength={200}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "password-error" : "password-hint"}
                className={inputBaseClass}
              />
              <p id="password-hint" className="text-xs text-stone-500">
                At least 8 characters. Only needed if this email does not have an account yet.
              </p>
              {fieldErrors.password ? (
                <p id="password-error" className="text-xs text-red-700">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="transactionId" className="block text-sm font-medium text-stone-800">
              Transaction / reference ID
            </label>
            <input
              id="transactionId"
              name="transactionId"
              type="text"
              autoComplete="off"
              maxLength={120}
              placeholder="From your bank transfer receipt (min. 4 characters)"
              value={transactionId}
              onChange={(event) => setTransactionId(event.target.value)}
              aria-invalid={Boolean(fieldErrors.transactionId)}
              aria-describedby={fieldErrors.transactionId ? "transactionId-error" : undefined}
              className={inputBaseClass}
            />
            {fieldErrors.transactionId ? (
              <p id="transactionId-error" className="text-xs text-red-700">
                {fieldErrors.transactionId}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="screenshot" className="block text-sm font-medium text-stone-800">
              Payment screenshot
            </label>
            <p className="text-xs text-stone-500">
              JPG, PNG or WebP · max 5 MB. Uploaded directly to secure storage.
            </p>
            <input
              id="screenshot"
              name="screenshot"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              aria-invalid={Boolean(upload.error) || Boolean(fieldErrors.screenshotPath)}
              aria-describedby={
                upload.error || fieldErrors.screenshotPath ? "screenshot-error" : undefined
              }
              className="block w-full cursor-pointer rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-stone-700"
            />
            {upload.status === "uploading" ? (
              <p className="text-xs text-stone-600" role="status">
                Uploading screenshot…
              </p>
            ) : null}
            {upload.status === "ready" && upload.previewUrl ? (
              <div className="mt-2 space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
                <Image
                  src={upload.previewUrl}
                  alt="Payment screenshot preview"
                  width={480}
                  height={320}
                  unoptimized
                  className="max-h-64 w-auto rounded-lg border border-stone-200 bg-white object-contain"
                />
                <p className="text-xs text-stone-600" role="status">
                  Uploaded: {upload.fileName}. You can upload a different image to replace it.
                </p>
              </div>
            ) : null}
            {upload.error || fieldErrors.screenshotPath ? (
              <p id="screenshot-error" className="text-xs text-red-700" role="alert">
                {upload.error ?? fieldErrors.screenshotPath}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="otp" className="block text-sm font-medium text-stone-800">
              Email verification code
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="otp"
                name="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="6-digit code"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-invalid={Boolean(fieldErrors.otp)}
                aria-describedby={fieldErrors.otp ? "otp-error" : undefined}
                className={`${inputBaseClass} font-mono tracking-widest sm:max-w-56`}
              />
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={otpSending || startState !== "ready" || !order}
                className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {otpSending ? "Sending…" : otpSent ? "Resend code" : "Send verification code"}
              </button>
            </div>
            {otpMessage ? (
              <p className="text-xs text-emerald-700" role="status">
                {otpMessage}
              </p>
            ) : null}
            {otpError ? (
              <p className="text-xs text-red-700" role="alert">
                {otpError}
              </p>
            ) : null}
            {fieldErrors.otp ? (
              <p id="otp-error" className="text-xs text-red-700">
                {fieldErrors.otp}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <input
            id="terms"
            name="terms"
            type="checkbox"
            checked={terms}
            onChange={(event) => setTerms(event.target.checked)}
            aria-invalid={Boolean(fieldErrors.terms)}
            aria-describedby={fieldErrors.terms ? "terms-error" : undefined}
            className="mt-0.5 h-4 w-4 shrink-0 accent-stone-900"
          />
          <div className="space-y-1">
            <label htmlFor="terms" className="text-sm leading-relaxed text-stone-800">
              I agree to the{" "}
              <Link href="/terms" className="font-medium underline underline-offset-2">
                Terms of Service
              </Link>
              ,{" "}
              <Link href="/privacy" className="font-medium underline underline-offset-2">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link href="/refund-policy" className="font-medium underline underline-offset-2">
                Refund Policy
              </Link>
            </label>
            {fieldErrors.terms ? (
              <p id="terms-error" className="text-xs text-red-700">
                {fieldErrors.terms}
              </p>
            ) : null}
          </div>
        </div>

        {/* Turnstile widget (interaction-only, explicit render) */}
        <div className="mt-5">
          {turnstileSiteKey ? (
            <div ref={turnstileContainerRef} data-testid="turnstile-container" />
          ) : (
            <p className="text-xs text-amber-700">
              Security check is not configured. Please contact support.
            </p>
          )}
          {fieldErrors.turnstileToken ? (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.turnstileToken}</p>
          ) : null}
        </div>

        {submitError ? (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {submitError}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={
            submitting ||
            startState !== "ready" ||
            !order ||
            upload.status === "uploading"
          }
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-stone-900 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {submitting ? "Submitting…" : "Submit order"}
        </button>
        <p className="mt-3 text-xs leading-relaxed text-stone-500">
          By submitting you confirm the transfer was made for the exact amount above. Your
          order stays pending until our team reviews your payment proof.
        </p>
      </form>
    </div>
  );
}
