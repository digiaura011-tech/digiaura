"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  deleteMethod,
  mintMethodLogoUrl,
  saveMethod,
} from "@/actions/admin/methods";
import {
  errorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  successClass,
} from "@/components/auth/form-fields";
import { createClient } from "@/lib/supabase/client";
import { publicStorageUrl } from "@/lib/storage";

/**
 * Payment-method management UI (FR-6.7, T6.9). Create/edit rows (name,
 * instructions, optional logo, sort order, active toggle), delete guarded by
 * the order-count (history keeps its snapshot), and an inline notice whenever
 * zero methods are active — checkout is unusable then (the same warning is a
 * system banner on every admin page).
 */

export type MethodView = {
  id: string;
  name: string;
  instructions: string;
  logo_path: string | null;
  sort_order: number;
  active: boolean;
};

type MethodManagerProps = {
  methods: MethodView[];
  orderCounts: Record<string, number>;
};

type Message = { ok: boolean; text: string };
type LogoState = { stagingPath: string; previewUrl: string; name: string };

/** Mirrors lib/admin/payment-logo.ts limits (client-side fast checks). */
const MAX_LOGO_BYTES = 8 * 1024 * 1024;
const LOGO_MIMES = ["image/jpeg", "image/png", "image/webp"];
/** Bucket (0003_storage.sql) — client uploads go directly. */
const LOGO_BUCKET = "payment-logos";

const rowButtonClass =
  "rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";

export function MethodManager({ methods, orderCounts }: MethodManagerProps) {
  const router = useRouter();
  const [message, setMessage] = useState<Message | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeCount = methods.filter((row) => row.active).length;

  function report(result: { ok: boolean; message: string }) {
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) router.refresh();
  }

  async function runAction(
    id: string,
    action: () => Promise<{ ok: boolean; message: string }>,
  ) {
    if (busyId) return;
    setBusyId(id);
    setMessage(null);
    try {
      report(await action());
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(method: MethodView) {
    if (busyId) return;
    const orders = orderCounts[method.id] ?? 0;
    if (orders > 0) return; // button is disabled too — belt and braces
    if (!window.confirm(`Delete “${method.name}”? This cannot be undone.`)) return;
    await runAction(method.id, () => deleteMethod({ id: method.id }));
  }

  const editing = editingId ? (methods.find((row) => row.id === editingId) ?? null) : null;

  return (
    <div className="space-y-6">
      {message ? (
        <p className={message.ok ? successClass : errorClass} role="status">
          {message.text}
        </p>
      ) : null}

      {activeCount === 0 ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800"
        >
          No active payment methods — checkout is unusable. Activate an existing method or
          create one so customers can submit payment proofs.
        </div>
      ) : null}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">Methods</h2>
          <p className="text-sm text-stone-600">
            {methods.length} total · {activeCount} active — only active methods appear at
            checkout, ordered by sort order.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating((current) => !current);
            setEditingId(null);
            setMessage(null);
          }}
          className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100"
        >
          {creating ? "Cancel" : "+ New method"}
        </button>
      </header>

      {creating ? (
        <MethodForm
          onCancel={() => setCreating(false)}
          onSaved={(result) => {
            setCreating(false);
            report(result);
          }}
        />
      ) : null}

      {methods.length === 0 && !creating ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-stone-700">No payment methods yet.</p>
          <p className="mt-1 text-sm text-stone-500">
            Checkout shows “Payment methods are being configured” until at least one is active.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-stone-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
                <th scope="col" className="px-4 py-3">Method</th>
                <th scope="col" className="px-4 py-3">Instructions</th>
                <th scope="col" className="px-4 py-3">Sort</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Orders</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {methods.map((method) => {
                const orders = orderCounts[method.id] ?? 0;
                const isEditing = editingId === method.id;
                const busy = busyId === method.id;
                return (
                  <tr key={method.id} className="align-top hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {method.logo_path ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={publicStorageUrl(LOGO_BUCKET, method.logo_path)}
                            alt=""
                            className="size-10 rounded-lg border border-stone-200 bg-white object-contain p-1"
                          />
                        ) : (
                          <div className="flex size-10 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-xs text-stone-400">
                            no logo
                          </div>
                        )}
                        <div>
                          <p className="font-medium text-stone-900">{method.name}</p>
                          <p className="text-xs text-stone-500">
                            {method.logo_path ? "logo" : "text only"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-72 px-4 py-3">
                      <p className="line-clamp-3 text-stone-600">{method.instructions}</p>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{method.sort_order}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                          method.active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {method.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{orders}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(isEditing ? null : method.id);
                            setCreating(false);
                            setMessage(null);
                          }}
                          className={rowButtonClass}
                        >
                          {isEditing ? "Close" : "Edit"}
                        </button>
                        <button
                          type="button"
                          disabled={busy || orders > 0}
                          title={
                            orders > 0
                              ? "Orders reference this method — deactivate it instead"
                              : undefined
                          }
                          onClick={() => void handleDelete(method)}
                          className={`${rowButtonClass} border-red-200 text-red-700 hover:bg-red-50`}
                        >
                          {busy ? "…" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <MethodForm
          initial={editing}
          onCancel={() => setEditingId(null)}
          onSaved={(result) => {
            setEditingId(null);
            report(result);
          }}
        />
      ) : null}

      <p className="text-xs text-stone-500">
        Checkout reads active methods live on every request — changes apply immediately, no
        deploy. Need help?{" "}
        <Link
          href="/admin"
          className="font-medium text-stone-700 underline decoration-amber-600 decoration-2 underline-offset-4 hover:text-amber-800"
        >
          Back to the queue
        </Link>
        .
      </p>
    </div>
  );
}

// ── Create / edit form ───────────────────────────────────────────────────────

type MethodFormProps = {
  initial?: MethodView | null;
  onCancel: () => void;
  onSaved: (result: { ok: boolean; message: string }) => void;
};

function MethodForm({ initial = null, onCancel, onSaved }: MethodFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [instructions, setInstructions] = useState(initial?.instructions ?? "");
  const [sortOrder, setSortOrder] = useState(String(initial?.sort_order ?? 0));
  const [isActive, setIsActive] = useState(initial?.active ?? true);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [logo, setLogo] = useState<LogoState | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const err = (key: string) =>
    fieldErrors[key] ? <p className={errorClass}>{fieldErrors[key]}</p> : null;

  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setLogoError(null);
    if (!LOGO_MIMES.includes(chosen.type)) {
      setLogoError("Logo must be a JPG, PNG or WebP image.");
      return;
    }
    if (chosen.size > MAX_LOGO_BYTES) {
      setLogoError("Logo images must be 8 MB or smaller.");
      return;
    }
    setLogoUploading(true);
    try {
      const minted = await mintMethodLogoUrl({ contentType: chosen.type });
      if (!minted.ok || !minted.path || !minted.token) {
        setLogoError(minted.message ?? "Upload failed. Please try again.");
        return;
      }
      const supabase = createClient();
      const uploaded = await supabase.storage
        .from(LOGO_BUCKET)
        .uploadToSignedUrl(minted.path, minted.token, chosen, { contentType: chosen.type });
      if (uploaded.error) {
        setLogoError("Upload failed. Please try again.");
        return;
      }
      setLogo({
        stagingPath: minted.path,
        previewUrl: URL.createObjectURL(chosen),
        name: chosen.name,
      });
      setRemoveLogo(false);
    } catch {
      setLogoError("Upload failed. Please try again.");
    } finally {
      setLogoUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || logoUploading) return;
    setFieldErrors({});
    setSaving(true);
    try {
      const result = await saveMethod({
        id: initial?.id ?? null,
        name,
        instructions,
        sortOrder,
        active: isActive,
        logoUploadPath: logo?.stagingPath ?? null,
        removeLogo: removeLogo && !logo,
      });
      if (!result.ok && result.fieldErrors) setFieldErrors(result.fieldErrors);
      onSaved(result);
    } catch {
      onSaved({ ok: false, message: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  const existingLogoUrl =
    initial?.logo_path && !logo
      ? publicStorageUrl(LOGO_BUCKET, initial.logo_path)
      : null;
  const preview = logo?.previewUrl ?? existingLogoUrl;

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
      noValidate
    >
      <h2 className="text-base font-semibold text-stone-900">
        {initial ? `Edit “${initial.name}”` : "New payment method"}
      </h2>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <label htmlFor="method-name" className={labelClass}>
            Name
          </label>
          <input
            id="method-name"
            className={inputClass}
            value={name}
            maxLength={100}
            required
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Bank transfer — Meezan Bank"
          />
          {err("name")}
        </div>
        <div>
          <label htmlFor="method-sort" className={labelClass}>
            Sort order
          </label>
          <input
            id="method-sort"
            className={inputClass}
            value={sortOrder}
            inputMode="numeric"
            onChange={(event) => setSortOrder(event.target.value)}
          />
          <p className="mt-1 text-xs text-stone-500">Order customers see at checkout.</p>
          {err("sortOrder")}
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="method-instructions" className={labelClass}>
            Instructions (shown to the customer at checkout)
          </label>
          <textarea
            id="method-instructions"
            className={`${inputClass} min-h-32`}
            value={instructions}
            maxLength={5000}
            required
            onChange={(event) => setInstructions(event.target.value)}
            placeholder={"1. Transfer the exact amount to the account below\n2. Upload the receipt"}
          />
          <p className="mt-1 text-xs text-stone-500">{instructions.length}/5000</p>
          {err("instructions")}
        </div>

        <div className="lg:col-span-2">
          <span className={labelClass}>Logo (optional — JPG/PNG/WebP, ≤ 8 MB)</span>
          <div className="flex flex-wrap items-center gap-4">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt="Logo preview"
                className="h-16 rounded-lg border border-stone-200 bg-white object-contain p-1.5"
              />
            ) : (
              <div className="flex h-16 w-28 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-xs text-stone-500">
                no logo
              </div>
            )}
            <div className="min-w-52 flex-1">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={logoUploading}
                onChange={(event) => void handleLogoChange(event)}
                className="block w-full text-sm text-stone-600 file:mr-3 file:rounded-xl file:border file:border-stone-300 file:bg-white file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-stone-700 hover:file:bg-stone-50 disabled:opacity-60"
              />
              <p className="mt-1 text-xs text-stone-500">
                Resized to max 400 px wide WebP on save.
                {logo ? ` New: ${logo.name}` : ""}
              </p>
              {initial?.logo_path && !logo ? (
                <label className="mt-1.5 flex items-center gap-2 text-xs text-stone-600">
                  <input
                    type="checkbox"
                    className="size-3.5 rounded border-stone-300 text-stone-900 focus:ring-stone-900/10"
                    checked={removeLogo}
                    onChange={(event) => setRemoveLogo(event.target.checked)}
                  />
                  Remove the current logo
                </label>
              ) : null}
            </div>
          </div>
          {logoUploading ? (
            <p className="mt-2 text-xs text-stone-600" role="status">
              Uploading…
            </p>
          ) : null}
          {logoError ? <p className={errorClass}>{logoError}</p> : null}
          {err("logo")}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            className="size-4 rounded border-stone-300 text-stone-900 focus:ring-stone-900/10"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          Active (shown to customers at checkout)
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || logoUploading}
            className={primaryButtonClass.replace("w-full ", "")}
          >
            {saving ? "Saving…" : initial ? "Save changes" : "Create method"}
          </button>
        </div>
      </div>
      {err("form")}
    </form>
  );
}
