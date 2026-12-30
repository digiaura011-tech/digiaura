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
  type ReactNode,
} from "react";
import {
  mintProofUploadUrl,
  requestOtp,
  startOrder,
  submitCheckout,
} from "@/actions/checkout";
import { ProductCover } from "@/components/product-cover";
import {
  AlertIcon,
  ArrowRightIcon,
  BankIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  FileTextIcon,
  LockIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon,
} from "@/components/ui/icons";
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
  /** Optional — only styles the generated cover when there is no image. */
  subcategorySlug?: string;
  rootCategorySlug?: string;
  /** Optional — display only ("You save" line in the order summary). */
  compareAtPriceUsd?: number | null;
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

  // ── Presentation-only state (UI redesign) ───────────────────────────────
  // "I've made the transfer" reveals the proof step; the mobile summary can be
  // expanded. Neither changes what is validated or sent to the server.
  const [paid, setPaid] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [otpFocused, setOtpFocused] = useState(false);
  const proofRef = useRef<HTMLFormElement | null>(null);
  const paidShownRef = useRef(false);

  useEffect(() => {
    if (!paid || paidShownRef.current) return;
    paidShownRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    proofRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [paid]);

  // ── Derived display values ──────────────────────────────────────────────
  const displayAmountUsd = order ? order.amountUsd : product.priceUsd;
  const amountExact = formatUsdExact(displayAmountUsd);
  const exactUsdNotice = `Transfer exactly ${amountExact} USD — your bank must credit the full ${amountExact}. Any sender-side fees are your responsibility.`;

  if (!hasPaymentMethods) {
    return (
      <div className="mx-auto max-w-[1120px]">
        <CheckoutTitle />
        <section
          aria-labelledby="checkout-unavailable-heading"
          className="mt-10 flex gap-4 rounded-[28px] border border-line bg-white p-6 text-[15px] leading-relaxed text-ink-700 shadow-lift sm:p-8"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-paper text-ink-500 ring-1 ring-line">
            <AlertIcon size={20} />
          </span>
          <div>
            <h2 id="checkout-unavailable-heading" className="text-xl font-bold text-ink-950">
              Checkout is temporarily unavailable
            </h2>
            <p className="mt-2">
              Payment methods are being configured. Please check back soon, or contact us at{" "}
              <a href={`mailto:${supportEmail}`} className="font-medium text-aura-600 underline underline-offset-4">
                {supportEmail}
              </a>{" "}
              and we will help you complete your order for {product.title}.
            </p>
          </div>
        </section>
      </div>
    );
  }

  // Template (website templat/src/pages/Checkout.tsx) classes, inlined so the page matches it exactly.
  const labelClass = "text-sm font-semibold text-ink-950";
  const fieldInputClass = (invalid: boolean) =>
    `h-11 w-full rounded-lg border bg-white px-3.5 text-[15px] text-ink-950 placeholder:text-ink-300 transition-[border-color,box-shadow] duration-150 focus:border-aura-600 focus:ring-3 focus:ring-aura-600/15 focus:outline-none focus-visible:outline-none ${
      invalid ? "border-[#c2410c]" : "border-line-strong hover:border-ink-300"
    }`;
  const hintClass = "mt-1.5 text-sm text-ink-500";
  const errorTextClass = "mt-1.5 text-sm font-medium text-[#c2410c]";
  const btnBase =
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-55 active:translate-y-px";
  const btnPrimaryLg = `${btnBase} h-13 px-7 text-base bg-aura-600 text-white shadow-card hover:bg-aura-700`;
  const btnSecondary = `${btnBase} h-11 px-5 text-[15px] border border-line-strong bg-white text-ink-950 hover:border-ink-300 hover:bg-paper`;
  const btnSecondarySm = `${btnBase} h-9 px-3.5 text-sm border border-line-strong bg-white text-ink-950 hover:border-ink-300 hover:bg-paper`;
  const rowCopyClass =
    "grid size-8 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-ink-950/5 hover:text-ink-950";
  const sectionClass = "rounded-[28px] border border-line bg-white p-6 shadow-lift sm:p-8";
  const groupClass = "space-y-5 rounded-2xl border border-line p-5 sm:p-6";
  const openProofStep = () => setPaid(true);

  // Transfer-detail rows: "Label: value" lines of the method's instructions, then Amount and Reference.
  const instructionRows = selectedMethod ? parseInstructionRows(selectedMethod.instructions) : [];
  if (selectedIban && !instructionRows.some((row) => /iban/i.test(row.label))) {
    instructionRows.push({ label: "IBAN", value: selectedIban });
  }
  const detailRows = [
    ...instructionRows,
    { label: "Amount", value: `${amountExact} USD` },
    ...(order ? [{ label: "Reference", value: order.orderNo }] : []),
  ];

  const referenceStatus =
    startState === "starting" ? (
      <p className="mt-1 flex items-center gap-2 text-sm text-white/70" role="status">
        <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-aura-400 motion-reduce:animate-none" />
        Preparing your order reference…
      </p>
    ) : startState === "error" ? (
      <div className="mt-2 space-y-3">
        <p className="text-sm text-red-300" role="alert">
          {startError ?? "We could not prepare your order. Please try again."}
        </p>
        <button
          type="button"
          onClick={() => {
            setStartState("starting");
            setStartError(null);
            setStartAttempt((attempt) => attempt + 1);
          }}
          className={`${btnBase} h-9 px-3.5 text-sm bg-white text-ink-950 hover:bg-aura-50`}
        >
          Try again
        </button>
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-[1120px]">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={() => setTurnstileLoaded(true)}
      />

      <CheckoutTitle>
        <div className="w-full rounded-2xl bg-white/90 px-5 py-4 shadow-card ring-1 ring-line sm:w-[440px]">
          <CheckoutSteps current={paid ? 2 : 1} />
        </div>
      </CheckoutTitle>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
        <div className="order-2 min-w-0 space-y-6 lg:order-1">
          {/* Step 2: payment instructions */}
          <section aria-labelledby="pay-title" className={sectionClass}>
            <StepTitle n={2} id="pay-title" done={paid}>
              Pay by bank transfer
            </StepTitle>
            <p className="mt-2 text-ink-500">
              Transfer exactly <strong className="tabular text-ink-950">{amountExact} USD</strong> using the details below,
              with your order reference.
            </p>

            {/* Amount + reference */}
            <div className="on-dark relative mt-6 overflow-hidden rounded-2xl bg-ink-950 p-5 text-white sm:p-6">
              <div aria-hidden="true" className="absolute -top-16 -right-10 size-56 rounded-full bg-aura-400/25 blur-3xl" />
              <div aria-hidden="true" className="absolute -bottom-20 left-10 size-48 rounded-full bg-violet-glow/25 blur-3xl" />
              <div className="relative grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">Amount to transfer</p>
                  <p className="tabular mt-1 font-display text-3xl font-extrabold">
                    {amountExact} <span className="text-lg font-bold text-white/70">USD</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">Order reference</p>
                  {order ? (
                    <div className="mt-1 flex items-center gap-2">
                      <p className="tabular font-display text-xl font-extrabold [overflow-wrap:anywhere] text-aura-400">
                        {order.orderNo}
                      </p>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(order.orderNo, "reference-a")}
                        className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                        aria-label="Copy order reference"
                      >
                        {copiedKey === "reference-a" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                      </button>
                    </div>
                  ) : (
                    referenceStatus
                  )}
                  <p className="mt-0.5 text-xs text-white/60">Put it in the transfer description.</p>
                </div>
              </div>
            </div>

            {paymentMethods.length > 1 ? (
              <fieldset className="mt-6">
                <legend className="mb-2 text-sm font-semibold text-ink-950">Payment method</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {paymentMethods.map((method) => {
                    const checked = method.id === selectedMethodId;
                    return (
                      <label
                        key={method.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-aura-600/20 ${
                          checked ? "border-aura-600 bg-aura-50" : "border-line-strong"
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={method.id}
                          checked={checked}
                          onChange={() => setSelectedMethodId(method.id)}
                          className="size-4 accent-aura-600"
                        />
                        <PaymentMethodMark method={method} small />
                        <span className="font-semibold text-ink-950">{method.name}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}
            {fieldErrors.paymentMethodId ? (
              <p className={errorTextClass} role="alert">
                {fieldErrors.paymentMethodId}
              </p>
            ) : null}

            {selectedMethod ? (
              <div className="mt-6 overflow-hidden rounded-2xl border border-line">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
                  <p className="flex items-center gap-2.5 font-semibold text-ink-950">
                    <PaymentMethodMark method={selectedMethod} />
                    {selectedMethod.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(selectedMethod.instructions, "instructions")}
                    className={btnSecondarySm}
                  >
                    {copiedKey === "instructions" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                    {copiedKey === "instructions" ? "Copied" : "Copy instructions"}
                  </button>
                </div>
                <dl className="divide-y divide-line">
                  {detailRows.map((row, index) => {
                    const key = `row-${index}`;
                    return row.label ? (
                      <div key={key} className="grid items-center gap-x-3 px-4 py-3 text-[15px] sm:grid-cols-[160px_1fr]">
                        <dt className="text-sm text-ink-500 sm:text-[15px]">{row.label}</dt>
                        <dd className="flex items-center justify-between gap-3">
                          <span
                            className={`tabular font-semibold [overflow-wrap:anywhere] ${
                              row.label === "Reference" ? "text-aura-700" : "text-ink-950"
                            }`}
                          >
                            {row.value}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(row.value, key)}
                            className={rowCopyClass}
                            aria-label={`Copy ${row.label === row.label.toUpperCase() ? row.label : row.label.toLowerCase()}`}
                          >
                            {copiedKey === key ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                          </button>
                        </dd>
                      </div>
                    ) : (
                      <div key={key} className="px-4 py-3 text-[15px] font-semibold [overflow-wrap:anywhere] text-ink-950">
                        {row.value}
                      </div>
                    );
                  })}
                </dl>
              </div>
            ) : null}

            <div className="mt-5 flex gap-2.5 rounded-xl bg-aura-50 p-4 text-sm text-ink-700 ring-1 ring-aura-600/10">
              <InfoIcon />
              <div className="space-y-1.5">
                <p>{CURRENCY_NOTE}</p>
                <p className="font-semibold text-ink-950">{exactUsdNotice}</p>
                <p>{DELIVERY_WORDING}</p>
              </div>
            </div>

            {!paid ? (
              <button type="button" onClick={openProofStep} className={`${btnPrimaryLg} group mt-6 w-full sm:w-auto`}>
                I&apos;ve made the transfer
                <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : null}
          </section>

          {/* Step 3: proof + account. Every field stays in the HTML; the step is shown once opened. */}
          <form
            ref={proofRef}
            noValidate
            onSubmit={handleSubmit}
            aria-labelledby="proof-title"
            className={`scroll-mt-6 rounded-[28px] border p-6 sm:p-8 ${
              paid ? "border-line bg-white shadow-lift" : "border-dashed border-line-strong bg-white/60"
            }`}
          >
            <StepTitle n={3} id="proof-title">
              Payment proof &amp; your details
            </StepTitle>

            {!paid ? (
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <span className="grid size-11 place-items-center rounded-xl bg-paper text-ink-500 ring-1 ring-line">
                  <LockIcon size={20} />
                </span>
                <p className="flex-1 text-ink-500">
                  After your transfer, add the proof here.{" "}
                  <button
                    type="button"
                    className="font-semibold text-aura-600 underline underline-offset-4"
                    onClick={openProofStep}
                  >
                    Open this step
                  </button>
                </p>
              </div>
            ) : null}

            <div className={paid ? "mt-6 space-y-5" : "hidden"}>
              <fieldset className={groupClass}>
                <legend className="sr-only">Your details</legend>
                <GroupTitle icon={<UserIcon size={18} />}>Your details</GroupTitle>

                <div>
                  <div className="mb-1.5">
                    <label htmlFor="fullName" className={labelClass}>
                      Full name
                    </label>
                  </div>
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
                    className={fieldInputClass(Boolean(fieldErrors.fullName))}
                  />
                  {fieldErrors.fullName ? (
                    <p id="fullName-error" className={errorTextClass}>
                      {fieldErrors.fullName}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5">
                      <label htmlFor="email" className={labelClass}>
                        Email
                      </label>
                    </div>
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
                            : "email-sent-hint"
                      }
                      className={`${fieldInputClass(Boolean(fieldErrors.email))} ${customer.loggedIn ? "bg-paper text-ink-500" : ""}`}
                    />
                    {customer.loggedIn ? (
                      <p id="email-hint" className={hintClass}>
                        Purchases are linked to your account email.
                      </p>
                    ) : !fieldErrors.email ? (
                      <p id="email-sent-hint" className={hintClass}>
                        Your download link is sent here.
                      </p>
                    ) : null}
                    {fieldErrors.email ? (
                      <p id="email-error" className={errorTextClass}>
                        {fieldErrors.email}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <div className="mb-1.5">
                      <label htmlFor="phone" className={labelClass}>
                        Phone
                      </label>
                    </div>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      maxLength={24}
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
                      className={fieldInputClass(Boolean(fieldErrors.phone))}
                    />
                    {fieldErrors.phone ? (
                      <p id="phone-error" className={errorTextClass}>
                        {fieldErrors.phone}
                      </p>
                    ) : null}
                  </div>
                </div>

                {!customer.loggedIn ? (
                  <div>
                    <div className="mb-1.5">
                      <label htmlFor="password" className={labelClass}>
                        Create a password
                      </label>
                    </div>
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
                      className={fieldInputClass(Boolean(fieldErrors.password))}
                    />
                    {!fieldErrors.password ? (
                      <p id="password-hint" className={hintClass}>
                        At least 8 characters. Your account is created with this order so you can see your downloads
                        later. Already have an account? Leave this empty.
                      </p>
                    ) : null}
                    {fieldErrors.password ? (
                      <p id="password-error" className={errorTextClass}>
                        {fieldErrors.password}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="flex items-center gap-2 rounded-lg bg-aura-50 px-3 py-2.5 text-sm text-ink-700">
                    <CheckIcon size={16} className="text-aura-600" /> You already have an account — this order will be added to
                    it.
                  </p>
                )}
              </fieldset>

              <fieldset className={groupClass}>
                <legend className="sr-only">Payment proof</legend>
                <GroupTitle icon={<FileTextIcon size={18} />}>Payment proof</GroupTitle>

                <div>
                  <div className="mb-1.5">
                    <label htmlFor="transactionId" className={labelClass}>
                      Transaction / reference ID
                    </label>
                  </div>
                  <input
                    id="transactionId"
                    name="transactionId"
                    type="text"
                    autoComplete="off"
                    maxLength={120}
                    value={transactionId}
                    onChange={(event) => setTransactionId(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.transactionId)}
                    aria-describedby={fieldErrors.transactionId ? "transactionId-error" : "transactionId-hint"}
                    className={fieldInputClass(Boolean(fieldErrors.transactionId))}
                  />
                  {fieldErrors.transactionId ? (
                    <p id="transactionId-error" className={errorTextClass}>
                      {fieldErrors.transactionId}
                    </p>
                  ) : (
                    <p id="transactionId-hint" className={hintClass}>
                      As shown in your banking app or receipt.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="screenshot" className={`mb-1.5 block ${labelClass}`}>
                    Payment screenshot
                  </label>
                  <div className="group relative">
                    {upload.status === "ready" && upload.previewUrl ? (
                      <div className="flex items-center gap-4 rounded-xl border border-line-strong bg-white p-3">
                        <Image
                          src={upload.previewUrl}
                          alt="Payment screenshot preview"
                          width={64}
                          height={64}
                          unoptimized
                          className="size-16 rounded-lg border border-line object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-ink-950">{upload.fileName}</p>
                          <p className="text-sm text-ink-500" role="status">
                            Uploaded. Choose another image to replace it.
                          </p>
                        </div>
                        <label
                          htmlFor="screenshot"
                          className="grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-ink-950/5"
                          title="Replace screenshot"
                        >
                          <RefreshIcon />
                          <span className="sr-only">Replace screenshot</span>
                        </label>
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className={`flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors group-has-[:focus-visible]:border-aura-600 group-has-[:focus-visible]:bg-aura-50 ${
                          upload.error || fieldErrors.screenshotPath
                            ? "border-[#c2410c] bg-[#fff4ed]"
                            : "border-line-strong bg-white group-hover:border-ink-300"
                        }`}
                      >
                        <ImageUpIcon />
                        <span className="font-semibold text-ink-950">
                          {upload.status === "uploading" ? (
                            "Uploading screenshot…"
                          ) : (
                            <>
                              Drop your screenshot here or{" "}
                              <span className="text-aura-600 underline underline-offset-4">browse</span>
                            </>
                          )}
                        </span>
                        <span className="mt-1 text-sm text-ink-500">JPG, PNG or WebP, up to 5 MB</span>
                      </div>
                    )}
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
                      className={
                        upload.status === "ready" && upload.previewUrl
                          ? "sr-only"
                          : "absolute inset-0 size-full cursor-pointer opacity-0"
                      }
                    />
                  </div>
                  {upload.status === "uploading" ? (
                    <p className="sr-only" role="status">
                      Uploading screenshot…
                    </p>
                  ) : null}
                  {upload.error || fieldErrors.screenshotPath ? (
                    <p id="screenshot-error" className={errorTextClass} role="alert">
                      {upload.error ?? fieldErrors.screenshotPath}
                    </p>
                  ) : null}
                </div>
              </fieldset>

              <fieldset className={groupClass}>
                <legend className="sr-only">Email verification code</legend>
                <GroupTitle icon={<MailIcon size={18} />}>Verify your email</GroupTitle>
                <p id="code-hint" className="-mt-2 text-sm text-ink-500">
                  We send a 6-digit code to confirm your email address.
                </p>
                <label htmlFor="otp" className="sr-only">
                  Email verification code
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative w-full max-w-[304px] sm:max-w-[328px]">
                    <div aria-hidden="true" className="grid grid-cols-6 gap-2">
                      {Array.from({ length: 6 }, (_, index) => (
                        <span
                          key={index}
                          className={`tabular grid h-12 place-items-center rounded-lg border bg-white text-lg font-semibold text-ink-950 ${
                            otpFocused && index === Math.min(otp.length, 5)
                              ? "border-aura-600 ring-3 ring-aura-600/15"
                              : fieldErrors.otp
                                ? "border-[#c2410c]"
                                : "border-line-strong"
                          }`}
                        >
                          {otp[index] ?? ""}
                        </span>
                      ))}
                    </div>
                    <input
                      id="otp"
                      name="otp"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      onFocus={() => setOtpFocused(true)}
                      onBlur={() => setOtpFocused(false)}
                      aria-invalid={Boolean(fieldErrors.otp)}
                      aria-describedby={fieldErrors.otp ? "code-hint otp-error" : "code-hint"}
                      className="absolute inset-0 size-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSendOtp}
                    disabled={otpSending || startState !== "ready" || !order}
                    className={btnSecondary}
                  >
                    {otpSending ? "Sending…" : otpSent ? "Send again" : "Send verification code"}
                  </button>
                </div>
                {otpMessage ? (
                  <p className="flex items-center gap-1.5 text-sm text-[#15803d]" role="status">
                    <MailIcon size={16} /> {otpMessage}
                  </p>
                ) : null}
                {otpError ? (
                  <p className="text-sm font-medium text-[#c2410c]" role="alert">
                    {otpError}
                  </p>
                ) : null}
                {fieldErrors.otp ? (
                  <p id="otp-error" className="text-sm font-medium text-[#c2410c]">
                    {fieldErrors.otp}
                  </p>
                ) : null}
              </fieldset>

              <div className="space-y-4 rounded-2xl bg-paper p-5 ring-1 ring-line sm:p-6">
                <div className="flex items-start gap-3 text-[15px]">
                  <input
                    id="terms"
                    name="terms"
                    type="checkbox"
                    checked={terms}
                    onChange={(event) => setTerms(event.target.checked)}
                    aria-invalid={Boolean(fieldErrors.terms)}
                    aria-describedby={fieldErrors.terms ? "terms-error" : undefined}
                    className="mt-1 size-4.5 shrink-0 accent-aura-600"
                  />
                  <label htmlFor="terms">
                    I agree to the{" "}
                    <Link href="/terms" target="_blank" className="font-medium text-aura-600 underline underline-offset-4">
                      Terms of Service
                    </Link>
                    ,{" "}
                    <Link href="/privacy" target="_blank" className="font-medium text-aura-600 underline underline-offset-4">
                      Privacy Policy
                    </Link>{" "}
                    and{" "}
                    <Link href="/refund-policy" target="_blank" className="font-medium text-aura-600 underline underline-offset-4">
                      Refund Policy
                    </Link>
                    .
                  </label>
                </div>
                {fieldErrors.terms ? (
                  <p id="terms-error" className="text-sm font-medium text-[#c2410c]">
                    {fieldErrors.terms}
                  </p>
                ) : null}

                {/* Turnstile widget (interaction-only, explicit render) */}
                {turnstileSiteKey ? (
                  <div ref={turnstileContainerRef} data-testid="turnstile-container" />
                ) : (
                  <p className="flex items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-sm text-ink-500">
                    <ShieldCheckIcon size={16} className="text-aura-600" />
                    Security check is not configured. Please contact support.
                  </p>
                )}
                {fieldErrors.turnstileToken ? (
                  <p className="text-sm font-medium text-[#c2410c]">{fieldErrors.turnstileToken}</p>
                ) : null}

                {submitError ? (
                  <p role="alert" className="rounded-lg bg-[#fff4ed] px-4 py-3 text-sm font-medium text-[#c2410c]">
                    {submitError}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    startState !== "ready" ||
                    !order ||
                    upload.status === "uploading"
                  }
                  aria-busy={submitting || undefined}
                  className={`${btnPrimaryLg} w-full`}
                >
                  <LockIcon size={16} />
                  {submitting ? "Submitting…" : "Submit order"}
                </button>
                <p className="text-center text-sm text-ink-500">
                  We check your payment and email your download link. {DELIVERY_WORDING}
                </p>
              </div>
            </div>
          </form>
        </div>

        {/* Step 1 — "Your order". Sidebar on desktop, collapsible card at the top on mobile. */}
        <aside aria-labelledby="summary-title" className="order-1 lg:sticky lg:top-6 lg:order-2 lg:self-start">
          <div className="rounded-[28px] border border-line bg-white p-6 shadow-lift">
            <h2 id="summary-title" className="sr-only lg:not-sr-only lg:flex lg:items-center lg:gap-3 lg:text-xl lg:font-bold lg:text-ink-950">
              <span aria-hidden="true" className="hidden size-9 place-items-center rounded-xl bg-aura-600 text-white lg:grid">
                <CheckIcon size={18} />
              </span>
              Your order
            </h2>
            <button
              type="button"
              className="flex w-full items-center gap-3 text-left lg:hidden"
              aria-expanded={summaryOpen}
              aria-controls="order-summary-details"
              onClick={() => setSummaryOpen((open) => !open)}
            >
              <span aria-hidden="true" className="w-14 shrink-0 overflow-hidden rounded-lg ring-1 ring-line">
                <ProductCover
                  path={product.coverImagePath}
                  title={product.title}
                  subcategoryName={product.subcategoryName}
                  subcategorySlug={product.subcategorySlug}
                  rootSlug={product.rootCategorySlug}
                  sizes="56px"
                  compact
                  className="aspect-[4/3] w-full"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base font-bold text-ink-950">
                  Your order · <span className="tabular">{amountExact}</span>
                </span>
                <span className="block truncate text-sm text-ink-500">{product.title}</span>
              </span>
              <ChevronDownIcon size={20} className={`shrink-0 transition-transform ${summaryOpen ? "rotate-180" : ""}`} />
            </button>

            <div id="order-summary-details" className={summaryOpen ? "mt-5" : "mt-5 hidden lg:block"}>
              <div className="overflow-hidden rounded-2xl ring-1 ring-line">
                <ProductCover
                  path={product.coverImagePath}
                  title={product.title}
                  subcategoryName={product.subcategoryName}
                  subcategorySlug={product.subcategorySlug}
                  rootSlug={product.rootCategorySlug}
                  sizes="340px"
                  className="aspect-[4/3] w-full"
                />
              </div>
              <p className="mt-4 font-display text-lg leading-snug font-bold text-ink-950">{product.title}</p>
              <p className="mt-0.5 text-sm text-ink-500">Digital download · one product per order</p>

              <dl className="mt-5 space-y-2.5 border-t border-line pt-5 text-[15px]">
                <div className="flex justify-between">
                  <dt className="text-ink-500">Price</dt>
                  <dd className="tabular">{formatUsdExact(product.priceUsd)}</dd>
                </div>
                {product.compareAtPriceUsd && product.compareAtPriceUsd > product.priceUsd ? (
                  <div className="flex justify-between">
                    <dt className="text-ink-500">You save</dt>
                    <dd className="tabular text-[#15803d]">
                      −{formatUsdExact(product.compareAtPriceUsd - product.priceUsd)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between border-t border-line pt-3 text-ink-950">
                  <dt className="font-bold">Total</dt>
                  <dd className="tabular text-2xl font-extrabold">
                    {amountExact} <span className="text-sm font-semibold text-ink-500">USD</span>
                  </dd>
                </div>
              </dl>

              <div className="on-dark mt-5 rounded-2xl bg-ink-950 p-4 text-white">
                <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">Your order reference</p>
                {order ? (
                  <p data-order-reference className="tabular mt-1 font-display text-xl font-bold text-aura-400">
                    {order.orderNo}
                  </p>
                ) : (
                  referenceStatus
                )}
                <p className="mt-1 text-xs text-white/60">Add this to your bank transfer description.</p>
              </div>

              <ul className="mt-5 space-y-2.5 text-sm text-ink-700" role="list">
                <li className="flex gap-2.5">
                  <ShieldCheckIcon size={18} className="shrink-0 text-aura-600" /> Your payment is checked by a person
                </li>
                <li className="flex gap-2.5">
                  <ClockIcon size={18} className="shrink-0 text-aura-600" /> Download link emailed within 24 hours
                </li>
                <li className="flex gap-2.5">
                  <FileTextIcon size={18} className="shrink-0 text-aura-600" />
                  <span>
                    See our{" "}
                    <Link href="/refund-policy" target="_blank" className="font-medium text-aura-700 underline underline-offset-4">
                      Refund Policy
                    </Link>
                  </span>
                </li>
              </ul>
            </div>
            {!summaryOpen ? (
              <div className="mt-3 text-sm text-ink-500 lg:hidden">
                {order ? (
                  <p>
                    Reference <span className="tabular font-semibold text-aura-700">{order.orderNo}</span>
                  </p>
                ) : startState === "error" ? (
                  <div className="space-y-2">
                    <p className="text-[#c2410c]">{startError ?? "We could not prepare your order. Please try again."}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setStartState("starting");
                        setStartError(null);
                        setStartAttempt((attempt) => attempt + 1);
                      }}
                      className={btnSecondarySm}
                    >
                      Try again
                    </button>
                  </div>
                ) : (
                  <p>Preparing your order reference…</p>
                )}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Currency note — wording confirmed by the owner for the template (29 Dec 2026). */
const CURRENCY_NOTE =
  "Prices are in US dollars (USD). If your account is in another currency, transfer the equivalent of the USD total at your bank's exchange rate. Put your order reference in the transfer description.";

/** Splits free-text instructions into "Label: value" rows; other lines become label-less rows. */
function parseInstructionRows(instructions: string): { label: string; value: string }[] {
  return instructions
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([^:]{1,40}):\s*(.+)$/.exec(line);
      return match ? { label: match[1].trim(), value: match[2].trim() } : { label: "", value: line };
    });
}

/** Page title row. The steps card is passed as children. */
function CheckoutTitle({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink-950 sm:text-[40px]">Checkout</h1>
        <p className="mt-1.5 text-ink-500">Three short steps. No card details needed — you pay by bank transfer.</p>
      </div>
      {children}
    </div>
  );
}

/** Checkout progress: 1 Order · 2 Pay · 3 Proof (display only). */
function CheckoutSteps({ current }: { current: number }) {
  const steps = ["Order", "Pay", "Proof"];
  return (
    <ol className="flex items-center gap-2 sm:gap-3" aria-label="Checkout progress">
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 sm:gap-3" aria-current={active ? "step" : undefined}>
            <span
              className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors ${
                done ? "bg-aura-600 text-white" : active ? "bg-ink-950 text-white" : "border border-line-strong bg-white text-ink-500"
              }`}
            >
              {done ? <CheckIcon size={16} /> : index + 1}
            </span>
            <span className={`text-sm font-semibold ${active || done ? "text-ink-950" : "text-ink-500"}`}>
              {label}
              <span className="sr-only">{done ? " (done)" : active ? " (current step)" : ""}</span>
            </span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className={`h-px flex-1 ${done ? "bg-aura-600" : "bg-line-strong"}`} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function StepTitle({ n, id, done, children }: { n: number; id: string; done?: boolean; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-3 text-xl font-bold text-ink-950 sm:text-2xl">
      <span
        aria-hidden="true"
        className={`grid size-9 place-items-center rounded-xl font-sans text-sm font-bold text-white ${
          done ? "bg-aura-600" : "bg-ink-950"
        }`}
      >
        {done ? <CheckIcon size={18} /> : n}
      </span>
      {children}
    </h2>
  );
}

function GroupTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p aria-hidden="true" className="flex items-center gap-2.5 text-base font-bold text-ink-950">
      <span className="grid size-8 place-items-center rounded-lg bg-aura-50 text-aura-600">{icon}</span>
      {children}
    </p>
  );
}

function PaymentMethodMark({ method, small }: { method: CheckoutPaymentMethod; small?: boolean }) {
  if (method.logoPath) {
    return (
      <Image
        src={publicStorageUrl("payment-logos", method.logoPath)}
        alt=""
        width={32}
        height={32}
        unoptimized
        className={`${small ? "size-5" : "size-8"} shrink-0 rounded-lg bg-white object-contain`}
      />
    );
  }
  return small ? (
    <BankIcon size={20} className="shrink-0 text-aura-600" />
  ) : (
    <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-aura-50 text-aura-600">
      <BankIcon size={18} />
    </span>
  );
}

/* Small icons used only here (lucide "info", "image-up", "refresh-cw" shapes). */
function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="mt-0.5 shrink-0 text-aura-600">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}

function ImageUpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="mb-2 text-aura-600">
      <path d="M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21" />
      <path d="m14 19.5 3-3 3 3M17 22v-5.5" />
      <circle cx="9" cy="9" r="2" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  );
}
