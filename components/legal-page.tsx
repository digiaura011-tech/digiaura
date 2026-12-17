import Link from "next/link";
import type { ReactNode } from "react";
import { SUPPORT_EMAIL } from "@/lib/site";

export function DraftPolicyNotice() {
  return (
    <aside
      role="note"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900"
    >
      <strong>Draft policy — pending legal review.</strong> This wording is a draft for launch
      readiness and must be reviewed by qualified counsel before the store goes live (risk R10
      in the project specification).
    </aside>
  );
}

type LegalPageProps = {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
};

export function LegalPage({ eyebrow, title, updated, children }: LegalPageProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <article className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-10">
        <header className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">{eyebrow}</p>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">{title}</h1>
          <p className="text-sm text-stone-500">Last updated: {updated}</p>
        </header>

        <DraftPolicyNotice />

        <div className="legal-body space-y-5 text-sm leading-relaxed text-stone-700">{children}</div>

        <footer className="rounded-2xl bg-stone-50 p-5 text-sm leading-relaxed text-stone-600">
          Questions about this policy? Email{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="font-medium text-stone-900 underline underline-offset-4"
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          or see the <Link href="/contact" className="underline underline-offset-4">Contact</Link> page.
        </footer>
      </article>
    </div>
  );
}
