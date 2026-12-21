"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  createSubcategory,
  deleteSubcategory,
  toggleSubcategoryActive,
  updateSubcategory,
} from "@/actions/admin/categories";
import {
  errorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  successClass,
} from "@/components/auth/form-fields";
import { slugify } from "@/lib/validation/slug";

/**
 * Category management UI (FR-6.8, T6.8). Roots render read-only (fixed in
 * v1 — the DB trigger backs this up); subcategories get create/edit forms,
 * an activate/deactivate toggle whose confirmation states how many published
 * products go hidden, a delete that is disabled while products reference the
 * row, and a "View products" deep link into the filtered product list.
 */

export type RootView = { id: string; name: string; slug: string };

export type SubcategoryView = {
  id: string;
  parent_id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
};

export type CategoryCounts = Record<string, { total: number; published: number }>;

type CategoryManagerProps = {
  roots: RootView[];
  subcategories: SubcategoryView[];
  counts: CategoryCounts;
};

type Message = { ok: boolean; text: string };

const rowButtonClass =
  "rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";

export function CategoryManager({ roots, subcategories, counts }: CategoryManagerProps) {
  const router = useRouter();
  const [message, setMessage] = useState<Message | null>(null);
  const [creatingRootId, setCreatingRootId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  async function handleToggle(sub: SubcategoryView) {
    if (busyId) return;
    const published = counts[sub.id]?.published ?? 0;
    const confirmText = sub.is_active
      ? `Deactivate “${sub.name}”? ${published} published product${published === 1 ? "" : "s"} will be hidden from the storefront until you reactivate it. The products keep their category — nothing is deleted.`
      : `Reactivate “${sub.name}”? Its products become visible on the storefront again.`;
    if (!window.confirm(confirmText)) return;
    await runAction(sub.id, () => toggleSubcategoryActive({ id: sub.id }));
  }

  async function handleDelete(sub: SubcategoryView) {
    if (busyId) return;
    const total = counts[sub.id]?.total ?? 0;
    if (total > 0) return; // button is disabled too — belt and braces
    if (!window.confirm(`Delete “${sub.name}”? This cannot be undone.`)) return;
    await runAction(sub.id, () => deleteSubcategory({ id: sub.id }));
  }

  return (
    <div className="space-y-6">
      {message ? (
        <p className={message.ok ? successClass : errorClass} role="status">
          {message.text}
        </p>
      ) : null}

      {roots.map((root) => {
        const subs = subcategories.filter((row) => row.parent_id === root.id);
        const creating = creatingRootId === root.id;

        return (
          <section
            key={root.id}
            className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-stone-900">{root.name}</h2>
                <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-600">
                  Fixed root
                </span>
                <span className="font-mono text-xs text-stone-500">/{root.slug}</span>
                <span className="text-xs text-stone-500">
                  {subs.length} subcategorie{subs.length === 1 ? "" : "s"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreatingRootId(creating ? null : root.id);
                  setEditingId(null);
                  setMessage(null);
                }}
                className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100"
              >
                {creating ? "Cancel" : "+ New subcategory"}
              </button>
            </header>

            {creating ? (
              <div className="mt-4">
                <SubcategoryForm
                  root={root}
                  onCancel={() => setCreatingRootId(null)}
                  onSaved={(result) => {
                    setCreatingRootId(null);
                    report(result);
                  }}
                />
              </div>
            ) : null}

            {subs.length === 0 && !creating ? (
              <p className="mt-4 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
                No subcategories yet — products need one before they can be published.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-sm">
                  <thead>
                    <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
                      <th scope="col" className="px-3 py-2.5">Name</th>
                      <th scope="col" className="px-3 py-2.5">Slug</th>
                      <th scope="col" className="px-3 py-2.5">Sort</th>
                      <th scope="col" className="px-3 py-2.5">Status</th>
                      <th scope="col" className="px-3 py-2.5">Products</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {subs.map((sub) => {
                      const countsForSub = counts[sub.id] ?? { total: 0, published: 0 };
                      const editing = editingId === sub.id;
                      const busy = busyId === sub.id;
                      return (
                        <tr key={sub.id} className="align-top hover:bg-stone-50/70">
                          <td className="px-3 py-3">
                            <p className="font-medium text-stone-900">{sub.name}</p>
                            {sub.description ? (
                              <p className="mt-0.5 max-w-64 truncate text-xs text-stone-500">
                                {sub.description}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-stone-600">
                            {sub.slug}
                          </td>
                          <td className="px-3 py-3 text-stone-600">{sub.sort_order}</td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                                sub.is_active
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {sub.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-stone-600">
                            {countsForSub.total}
                            <span className="text-xs text-stone-400">
                              {" "}
                              ({countsForSub.published} pub.)
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap justify-end gap-2">
                              <Link
                                href={`/admin/products?category=${sub.id}`}
                                className={rowButtonClass}
                              >
                                View products
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(editing ? null : sub.id);
                                  setCreatingRootId(null);
                                  setMessage(null);
                                }}
                                className={rowButtonClass}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggle(sub)}
                                className={rowButtonClass}
                              >
                                {busy
                                  ? "…"
                                  : sub.is_active
                                    ? "Deactivate"
                                    : "Activate"}
                              </button>
                              <button
                                type="button"
                                disabled={busy || countsForSub.total > 0}
                                title={
                                  countsForSub.total > 0
                                    ? "Reassign this category’s products first"
                                    : undefined
                                }
                                onClick={() => void handleDelete(sub)}
                                className={`${rowButtonClass} border-red-200 text-red-700 hover:bg-red-50`}
                              >
                                Delete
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

            {editingId && subs.some((row) => row.id === editingId) ? (
              <div className="mt-4">
                <SubcategoryForm
                  root={root}
                  initial={subs.find((row) => row.id === editingId) ?? null}
                  onCancel={() => setEditingId(null)}
                  onSaved={(result) => {
                    setEditingId(null);
                    report(result);
                  }}
                />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

// ── Create / edit form ───────────────────────────────────────────────────────

type SubcategoryFormProps = {
  root: RootView;
  initial?: SubcategoryView | null;
  onCancel: () => void;
  onSaved: (result: { ok: boolean; message: string }) => void;
};

function SubcategoryForm({ root, initial = null, onCancel, onSaved }: SubcategoryFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(initial !== null);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [sortOrder, setSortOrder] = useState(String(initial?.sort_order ?? 0));
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const err = (key: string) =>
    fieldErrors[key] ? <p className={errorClass}>{fieldErrors[key]}</p> : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        parentId: root.id,
        name,
        slug,
        description,
        sortOrder,
        isActive,
      };
      const result = initial
        ? await updateSubcategory({ id: initial.id, ...payload })
        : await createSubcategory(payload);
      if (!result.ok && result.fieldErrors) setFieldErrors(result.fieldErrors);
      onSaved(result);
    } catch {
      onSaved({ ok: false, message: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-stone-200 bg-stone-50/60 p-4"
      noValidate
    >
      <p className="text-sm font-semibold text-stone-800">
        {initial ? `Edit “${initial.name}”` : `New subcategory in ${root.name}`}
      </p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor={`cat-name-${root.id}`} className={labelClass}>
            Name
          </label>
          <input
            id={`cat-name-${root.id}`}
            className={inputClass}
            value={name}
            maxLength={100}
            required
            onChange={(event) => {
              setName(event.target.value);
              if (!slugEdited) setSlug(slugify(event.target.value, "subcategory"));
            }}
            placeholder="e.g. AI Workflows"
          />
          {err("name")}
        </div>
        <div>
          <label htmlFor={`cat-slug-${root.id}`} className={labelClass}>
            Slug
          </label>
          <input
            id={`cat-slug-${root.id}`}
            className={`${inputClass} font-mono`}
            value={slug}
            maxLength={200}
            required
            onChange={(event) => {
              setSlugEdited(true);
              setSlug(event.target.value);
            }}
            placeholder="auto-from-name"
          />
          {err("slug")}
        </div>
        <div>
          <label htmlFor={`cat-sort-${root.id}`} className={labelClass}>
            Sort order
          </label>
          <input
            id={`cat-sort-${root.id}`}
            className={inputClass}
            value={sortOrder}
            inputMode="numeric"
            onChange={(event) => setSortOrder(event.target.value)}
          />
          <p className="mt-1 text-xs text-stone-500">Order in customer filters.</p>
          {err("sortOrder")}
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label htmlFor={`cat-desc-${root.id}`} className={labelClass}>
            Description (optional)
          </label>
          <input
            id={`cat-desc-${root.id}`}
            className={inputClass}
            value={description}
            maxLength={1000}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Shown where?"
          />
          {err("description")}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            className="size-4 rounded border-stone-300 text-stone-900 focus:ring-stone-900/10"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          Active (visible in filters and usable for new products)
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className={primaryButtonClass.replace("w-full ", "")}
          >
            {saving ? "Saving…" : initial ? "Save changes" : "Create subcategory"}
          </button>
        </div>
      </div>
      {err("parentId")}
      {err("form")}
    </form>
  );
}
