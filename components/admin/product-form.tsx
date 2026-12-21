"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  deleteProduct,
  mintCoverUploadUrl,
  mintProductFileUploadUrl,
  saveProduct,
} from "@/actions/admin/products";
import {
  errorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  successClass,
} from "@/components/auth/form-fields";
import { createClient } from "@/lib/supabase/client";
import { slugify } from "@/lib/validation/slug";
import { publicStorageUrl } from "@/lib/storage";

/**
 * Ten-field product form (FR-6.5, T6.7). Direct-to-storage uploads (FR-6.5.1):
 * the browser mints a signed upload URL (path-only action), PUTs the raw
 * bytes straight to Supabase Storage, and only the staging path travels back
 * — the save action downloads + processes it server-side.
 *
 * Root → subcategory: the sub list is derived from the chosen root (active
 * only, current selection kept even if deactivated); changing the root clears
 * the selection. The server independently rejects a mismatched pair (AC-12).
 */

/** Mirrors lib/admin/product-image.ts limits (client-side fast checks). */
const MAX_COVER_BYTES = 8 * 1024 * 1024;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const COVER_MIMES = ["image/jpeg", "image/png", "image/webp"];
/** Buckets (0003_storage.sql) — client uploads go directly, bytes never hit the server. */
const COVER_BUCKET = "product-images";
const FILE_BUCKET = "products";

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  is_active: boolean;
};

export type ProductFormValues = {
  id: string;
  title: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  price_usd: number | string;
  compare_at_price_usd: number | string | null;
  category_id: string;
  status: string;
  is_featured_offer: boolean;
  cover_image_path: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size_bytes: number | null;
};

type ProductFormProps = {
  categories: CategoryRow[];
  product: ProductFormValues | null;
};

type Message = { ok: boolean; text: string };
type CoverState = { stagingPath: string | null; previewUrl: string; name: string };
type FileState = { stagingPath: string | null; name: string; size: number };

function toMoney(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

/** Local copy of the admin file-size label (kept out of the client bundle's sharp import). */
function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProductForm({ categories, product }: ProductFormProps) {
  const router = useRouter();
  const roots = categories.filter((row) => row.parent_id === null);

  const initialRoot = (() => {
    if (!product) return roots[0]?.slug ?? "";
    const category = categories.find((row) => row.id === product.category_id);
    const parent = category ? categories.find((row) => row.id === category.parent_id) : null;
    return parent?.slug ?? roots[0]?.slug ?? "";
  })();

  const [title, setTitle] = useState(product?.title ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  // Existing slugs stay put when the title changes; new products auto-sync.
  const [slugEdited, setSlugEdited] = useState(product !== null);
  const [tagline, setTagline] = useState(product?.tagline ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(toMoney(product?.price_usd));
  const [compareAt, setCompareAt] = useState(toMoney(product?.compare_at_price_usd));
  const [rootSlug, setRootSlug] = useState(initialRoot);
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [isFeatured, setIsFeatured] = useState(product?.is_featured_offer ?? false);

  const [cover, setCover] = useState<CoverState | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [file, setFile] = useState<FileState | null>(null);
  const [fileUploading, setFileUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const previewUrlRef = useRef<string | null>(null);

  const rootRow = roots.find((row) => row.slug === rootSlug) ?? null;
  const subcategories = categories.filter(
    (row) =>
      row.parent_id !== null &&
      rootRow !== null &&
      row.parent_id === rootRow.id &&
      (row.is_active || row.id === categoryId),
  );

  const err = (key: string): ReactNode =>
    fieldErrors[key] ? <p className={errorClass}>{fieldErrors[key]}</p> : null;

  function handleTitleChange(value: string) {
    setTitle(value);
    if (!slugEdited) setSlug(slugify(value));
  }

  function handleRootChange(value: string) {
    setRootSlug(value);
    setCategoryId(""); // changing the root clears and repopulates the sub list
  }

  // ── Cover upload (direct to storage, FR-6.5.1) ─────────────────────────────
  async function handleCoverChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setCoverError(null);
    if (!COVER_MIMES.includes(chosen.type)) {
      setCoverError("Cover must be a JPG, PNG or WebP image.");
      return;
    }
    if (chosen.size > MAX_COVER_BYTES) {
      setCoverError("Cover images must be 8 MB or smaller.");
      return;
    }
    setCoverUploading(true);
    try {
      const minted = await mintCoverUploadUrl({ contentType: chosen.type });
      if (!minted.ok || !minted.path || !minted.token) {
        setCoverError(minted.message ?? "Upload failed. Please try again.");
        return;
      }
      const supabase = createClient();
      const uploaded = await supabase.storage
        .from(COVER_BUCKET)
        .uploadToSignedUrl(minted.path, minted.token, chosen, { contentType: chosen.type });
      if (uploaded.error) {
        setCoverError("Upload failed. Please try again.");
        return;
      }
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const previewUrl = URL.createObjectURL(chosen);
      previewUrlRef.current = previewUrl;
      setCover({ stagingPath: minted.path, previewUrl, name: chosen.name });
    } catch {
      setCoverError("Upload failed. Please try again.");
    } finally {
      setCoverUploading(false);
    }
  }

  // ── Deliverable file upload (direct to storage) ────────────────────────────
  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setFileError(null);
    if (chosen.size === 0) {
      setFileError("That file is empty — choose a different file.");
      return;
    }
    if (chosen.size > MAX_FILE_BYTES) {
      setFileError("The deliverable file must be 50 MB or smaller.");
      return;
    }
    setFileUploading(true);
    try {
      const minted = await mintProductFileUploadUrl({ fileName: chosen.name });
      if (!minted.ok || !minted.path || !minted.token) {
        setFileError(minted.message ?? "Upload failed. Please try again.");
        return;
      }
      const supabase = createClient();
      const uploaded = await supabase.storage
        .from(FILE_BUCKET)
        .uploadToSignedUrl(minted.path, minted.token, chosen, {
          contentType: chosen.type || "application/octet-stream",
        });
      if (uploaded.error) {
        setFileError("Upload failed. Please try again.");
        return;
      }
      setFile({ stagingPath: minted.path, name: chosen.name, size: chosen.size });
    } catch {
      setFileError("Upload failed. Please try again.");
    } finally {
      setFileUploading(false);
    }
  }

  // ── Save (draft / publish) ─────────────────────────────────────────────────
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    // The clicked submit button carries the intent (`name="intent"`); the
    // native submitter is set by the browser when the form is submitted.
    const submitter = (event.nativeEvent as SubmitEvent).submitter as
      | HTMLButtonElement
      | null;
    const intent = submitter?.value === "publish" ? "publish" : "draft";
    setMessage(null);
    setFieldErrors({});
    setSaving(true);
    try {
      const result = await saveProduct({
        id: product?.id ?? null,
        title,
        slug,
        tagline,
        description,
        priceUsd: price,
        compareAtUsd: compareAt,
        rootSlug,
        categoryId,
        status: intent === "publish" ? "published" : "draft",
        isFeaturedOffer: isFeatured,
        coverUploadPath: cover?.stagingPath ?? null,
        fileUploadPath: file?.stagingPath ?? null,
        fileName: file?.name ?? null,
      });
      if (result.ok) {
        setMessage({ ok: true, text: result.message });
        setCover((current) => (current ? { ...current, stagingPath: null } : current));
        setFile((current) => (current ? { ...current, stagingPath: null } : current));
        if (!product && result.productId) {
          router.push(`/admin/products/${result.productId}`);
        } else {
          router.refresh();
        }
      } else {
        setMessage({ ok: false, text: result.message });
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      }
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  // ── Archive-aware delete (FR-6.5.2) ───────────────────────────────────────
  async function handleDelete() {
    if (!product || deleting || saving) return;
    const confirmed = window.confirm(
      "Delete this product? If any orders reference it, it will be archived instead so order history and download links keep working.",
    );
    if (!confirmed) return;
    setDeleting(true);
    setMessage(null);
    try {
      const result = await deleteProduct({ id: product.id });
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) router.push("/admin/products");
      else router.refresh();
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setDeleting(false);
    }
  }

  const existingCoverUrl =
    product?.cover_image_path && !cover
      ? publicStorageUrl(COVER_BUCKET, product.cover_image_path)
      : null;
  const coverPreview = cover?.previewUrl ?? existingCoverUrl;

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {message ? (
        <p className={message.ok ? successClass : errorClass} role="status">
          {message.text}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Details ─────────────────────────────────────────────────────── */}
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-stone-900">Details</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="product-title" className={labelClass}>
                Title
              </label>
              <input
                id="product-title"
                className={inputClass}
                value={title}
                maxLength={120}
                required
                onChange={(event) => handleTitleChange(event.target.value)}
                placeholder="e.g. AI Prompt Engineering Bundle"
              />
              {err("title")}
            </div>

            <div>
              <label htmlFor="product-slug" className={labelClass}>
                Slug
              </label>
              <input
                id="product-slug"
                className={`${inputClass} font-mono`}
                value={slug}
                maxLength={200}
                required
                onChange={(event) => {
                  setSlugEdited(true);
                  setSlug(event.target.value);
                }}
                placeholder="auto-generated-from-title"
              />
              <p className="mt-1 text-xs text-stone-500">
                {slugEdited
                  ? "Editable — lowercase letters, numbers and hyphens."
                  : "Generated from the title — edit it any time."}
              </p>
              {err("slug")}
            </div>

            <div>
              <label htmlFor="product-tagline" className={labelClass}>
                Short description (on product cards)
              </label>
              <input
                id="product-tagline"
                className={inputClass}
                value={tagline}
                maxLength={200}
                required
                onChange={(event) => setTagline(event.target.value)}
                placeholder="One line that sells the product"
              />
              <p className="mt-1 text-xs text-stone-500">{tagline.length}/200</p>
              {err("tagline")}
            </div>

            <div>
              <label htmlFor="product-description" className={labelClass}>
                Full description (Markdown)
              </label>
              <textarea
                id="product-description"
                className={`${inputClass} min-h-48 font-mono`}
                value={description}
                maxLength={20000}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={"## What's inside\n\n- Item one\n- Item two"}
              />
              <p className="mt-1 text-xs text-stone-500">
                Rendered with sanitization — raw HTML is never executed.
              </p>
              {err("description")}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="product-price" className={labelClass}>
                  Price (USD)
                </label>
                <input
                  id="product-price"
                  className={inputClass}
                  value={price}
                  required
                  inputMode="decimal"
                  onChange={(event) => setPrice(event.target.value)}
                  placeholder="49.00"
                />
                {err("priceUsd")}
              </div>
              <div>
                <label htmlFor="product-compare" className={labelClass}>
                  Compare-at price (optional)
                </label>
                <input
                  id="product-compare"
                  className={inputClass}
                  value={compareAt}
                  inputMode="decimal"
                  onChange={(event) => setCompareAt(event.target.value)}
                  placeholder="99.00"
                />
                {err("compareAtUsd")}
              </div>
            </div>
          </div>
        </section>

        {/* ── Category ────────────────────────────────────────────────────── */}
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-stone-900">Category</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="product-root" className={labelClass}>
                Main category
              </label>
              <select
                id="product-root"
                className={inputClass}
                value={rootSlug}
                onChange={(event) => handleRootChange(event.target.value)}
              >
                {roots.map((root) => (
                  <option key={root.id} value={root.slug}>
                    {root.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="product-subcategory" className={labelClass}>
                Subcategory
              </label>
              <select
                id="product-subcategory"
                className={inputClass}
                value={categoryId}
                required
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">
                  {subcategories.length === 0
                    ? "No subcategories in this category yet"
                    : "Choose a subcategory…"}
                </option>
                {subcategories.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                    {row.is_active ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-stone-500">
                Only active subcategories are offered; your current one stays listed even if
                deactivated. Manage them under Categories.
              </p>
              {err("categoryId")}
              {err("rootSlug")}
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 rounded border-stone-300 text-stone-900 focus:ring-stone-900/10"
                  checked={isFeatured}
                  onChange={(event) => setIsFeatured(event.target.checked)}
                />
                <span className="text-sm text-stone-700">
                  <span className="font-semibold">Feature as Offer</span> — shown in the Home
                  page offer section. Publishing unpublishes the previous offer automatically.
                </span>
              </label>
              <p className="mt-1.5 pl-6 text-xs text-stone-500">
                Requires a compare-at price higher than the price to display a discount.
              </p>
            </div>
          </div>
        </section>

        {/* ── Media ───────────────────────────────────────────────────────── */}
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-stone-900">Cover image</h2>
          <div className="mt-4 space-y-3">
            {coverPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coverPreview}
                alt="Cover preview"
                className="aspect-[4/3] w-full rounded-xl border border-stone-200 object-cover"
              />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-50 text-sm text-stone-500">
                No cover yet — a branded placeholder is used on the storefront.
              </div>
            )}
            <div>
              <label htmlFor="product-cover" className={labelClass}>
                {cover ? `New cover: ${cover.name}` : "Upload a cover (JPG/PNG/WebP, ≤ 8 MB)"}
              </label>
              <input
                id="product-cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={coverUploading}
                onChange={(event) => void handleCoverChange(event)}
                className="block w-full text-sm text-stone-600 file:mr-3 file:rounded-xl file:border file:border-stone-300 file:bg-white file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-stone-700 hover:file:bg-stone-50 disabled:opacity-60"
              />
              <p className="mt-1 text-xs text-stone-500">
                Resized to max 1200 px wide WebP on save.
              </p>
            </div>
            {coverUploading ? (
              <p className="text-xs text-stone-600" role="status">
                Uploading…
              </p>
            ) : null}
            {coverError ? <p className={errorClass}>{coverError}</p> : null}
            {err("cover")}
          </div>
        </section>

        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-stone-900">Deliverable file</h2>
          <div className="mt-4 space-y-3">
            {product?.file_path ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-stone-700">
                <p className="font-medium">
                  {product.file_name ?? "Current file"}{" "}
                  {formatFileSize(product.file_size_bytes) ? (
                    <span className="font-normal text-stone-500">
                      · {formatFileSize(product.file_size_bytes)}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-stone-500">
                  {file ? "Replacing with the new upload below." : "Customers download this file after approval."}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-3.5 text-sm text-stone-500">
                No file yet — required before publishing.
              </div>
            )}
            <div>
              <label htmlFor="product-file" className={labelClass}>
                {file ? `New file: ${file.name} (${formatFileSize(file.size)})` : "Upload the deliverable (≤ 50 MB)"}
              </label>
              <input
                id="product-file"
                type="file"
                disabled={fileUploading}
                onChange={(event) => void handleFileChange(event)}
                className="block w-full text-sm text-stone-600 file:mr-3 file:rounded-xl file:border file:border-stone-300 file:bg-white file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-stone-700 hover:file:bg-stone-50 disabled:opacity-60"
              />
            </div>
            {fileUploading ? (
              <p className="text-xs text-stone-600" role="status">
                Uploading…
              </p>
            ) : null}
            {fileError ? <p className={errorClass}>{fileError}</p> : null}
            {err("file")}
          </div>
        </section>
      </div>

      {/* ── Publish actions ────────────────────────────────────────────────── */}
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-stone-900">Publishing</h2>
        <p className="mt-1 text-sm text-stone-600">
          {product
            ? `Currently ${product.status}. Drafts and archived products are hidden from the storefront.`
            : "Save as a draft to finish later, or publish to make it visible immediately."}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="submit"
            name="intent"
            value="draft"
            disabled={saving || deleting || coverUploading || fileUploading}
            className={secondaryButtonClass}
          >
            {saving ? "Saving…" : "Save as draft"}
          </button>
          <button
            type="submit"
            name="intent"
            value="publish"
            disabled={saving || deleting || coverUploading || fileUploading}
            className={primaryButtonClass.replace("w-full ", "")}
          >
            {saving ? "Publishing…" : "Publish"}
          </button>
        </div>
      </section>

      {/* ── Danger zone ────────────────────────────────────────────────────── */}
      {product ? (
        <section className="rounded-3xl border border-red-200 bg-red-50/40 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-red-900">Archive / delete</h2>
          <p className="mt-1 text-sm text-red-800">
            Products with orders are archived instead of deleted, so order history and
            download links keep working.
          </p>
          <button
            type="button"
            disabled={deleting || saving}
            onClick={() => void handleDelete()}
            className="mt-3 inline-flex items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {deleting ? "Working…" : "Delete / archive product"}
          </button>
        </section>
      ) : null}
    </form>
  );
}
