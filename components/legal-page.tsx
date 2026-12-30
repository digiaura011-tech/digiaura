import Link from "next/link";
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { LEGAL_LINKS, SUPPORT_EMAIL, SUPPORT_RESPONSE_NOTE } from "@/lib/site";
import { HeroBackdrop, HeroPill } from "@/components/page-hero";
import { AlertIcon, FileTextIcon, MailIcon } from "@/components/ui/icons";
import { CalendarDaysIcon } from "@/components/ui/template-icons";

export function DraftPolicyNotice() {
  return (
    <aside
      role="note"
      className="flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm leading-relaxed text-amber-900"
    >
      <AlertIcon size={18} className="mt-0.5 shrink-0" />
      <p>
        <strong>Draft policy — pending legal review.</strong> This wording is a draft for launch
        readiness and must be reviewed by qualified counsel before the store goes live (risk R10
        in the project specification).
      </p>
    </aside>
  );
}

type LegalPageProps = {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
};

type ElementWithChildren = ReactElement<{ children?: ReactNode; id?: string }>;

/** Full policy names for the tab bar (LEGAL_LINKS keeps the short footer labels). */
const TAB_TITLES: Record<string, string> = {
  "/terms": "Terms of Service",
  "/privacy": "Privacy Policy",
  "/refund-policy": "Refund Policy",
};

/** One-line hero intro per policy (presentation only; the policy text below is unchanged). */
const INTROS: Record<string, string> = {
  "Terms of Service": "The terms that apply when you buy digital products from DG AURA.",
  "Privacy Policy": "How DG AURA collects, uses and protects your personal data.",
  "Refund Policy": "When refunds are possible for digital products bought from DG AURA.",
};

/** Plain text of a heading element (legal headings are static strings). */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node as ElementWithChildren).props.children);
  return "";
}

/**
 * Gives each top-level policy <section> an anchor id and collects its <h2>
 * text for the "On this page" list. Content is passed through unchanged.
 */
function withAnchors(children: ReactNode) {
  const toc: { id: string; label: string }[] = [];
  const sections = Children.map(children, (child, index) => {
    if (!isValidElement(child)) return child;
    const element = child as ElementWithChildren;
    const heading = Children.toArray(element.props.children).find(
      (node) => isValidElement(node) && node.type === "h2",
    );
    if (!heading) return child;
    const id = element.props.id ?? `section-${index + 1}`;
    const label = textOf(heading);
    toc.push({ id, label });
    const [number, text] = splitNumber(label, toc.length - 1);
    let numberedOnce = false;
    const numbered = Children.map(element.props.children, (node) =>
      !numberedOnce && isValidElement(node) && node.type === "h2" && (numberedOnce = true)
        ? cloneElement(node as ElementWithChildren, {
            children: (
              <>
                <span aria-hidden="true" className="tabular text-base font-bold text-aura-600">
                  {number}
                </span>{" "}
                {text}
              </>
            ),
          })
        : node,
    );
    return cloneElement(element, { id }, numbered);
  });
  return { sections, toc };
}

/** "3. When we may issue a refund" → ["03", "When we may issue a refund"]. */
function splitNumber(label: string, index: number): [string, string] {
  const match = /^(\d+)\.\s*(.*)$/.exec(label);
  const number = match ? match[1] : String(index + 1);
  return [number.padStart(2, "0"), match ? match[2] : label];
}

export function LegalPage({ eyebrow, title, updated, children }: LegalPageProps) {
  const { sections, toc } = withAnchors(children);
  const intro = INTROS[title];

  return (
    <div>
      <section
        aria-labelledby="page-title"
        className="on-dark relative isolate -mt-16 overflow-hidden bg-ink-950 pt-16 text-white"
      >
        <HeroBackdrop />
        <div className="container-page py-14 sm:py-20">
          <HeroPill>
            <span className="size-1.5 rounded-full bg-aura-400" aria-hidden="true" /> {eyebrow}
          </HeroPill>
          <h1
            id="page-title"
            className="mt-5 max-w-3xl text-[38px] leading-[1.08] font-extrabold tracking-tight text-white sm:text-[52px]"
          >
            {title}
          </h1>
          {intro ? <p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/70">{intro}</p> : null}
          <p className="mt-6 inline-flex items-center gap-2 text-sm text-white/70">
            <CalendarDaysIcon size={16} className="text-aura-400" /> Last updated: {updated}
          </p>
        </div>
      </section>

      {/* Switch between the three policies */}
      <div className="border-b border-line bg-white">
        <nav aria-label="Policies" className="container-page">
          <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {LEGAL_LINKS.map((link) => {
              const label = TAB_TITLES[link.href] ?? link.label;
              const active = label === title || title.startsWith(link.label);
              return (
                <li key={link.href} className="shrink-0">
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex h-14 items-center gap-2 border-b-2 px-4 text-[15px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? "border-aura-600 text-ink-950"
                        : "border-transparent text-ink-500 hover:text-ink-950"
                    }`}
                  >
                    <FileTextIcon size={16} /> {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="container-page grid gap-10 py-12 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-14 lg:py-16">
        {toc.length > 0 ? (
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[22px] border border-line bg-white p-5 shadow-card">
              <p className="mb-3 text-xs font-bold tracking-wide text-ink-500 uppercase">On this page</p>
              <ol className="space-y-1 text-[15px]">
                {toc.map((item, index) => {
                  const [number, text] = splitNumber(item.label, index);
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className="flex gap-3 rounded-lg px-2 py-1.5 text-ink-700 hover:bg-paper hover:text-ink-950"
                      >
                        <span className="tabular w-5 shrink-0 text-ink-500">{number}</span>
                        {text}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          </nav>
        ) : null}

        <div className="min-w-0 space-y-6">
          <DraftPolicyNotice />

          <article className="rounded-[28px] border border-line bg-white p-7 shadow-card sm:p-10">
            <div className="legal-body max-w-[70ch] text-[17px] leading-[1.75] text-ink-700 [&_a]:font-medium [&_a]:text-aura-600 [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-aura-700 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-baseline [&_h2]:gap-3 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-ink-950 [&_li]:marker:text-aura-600 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6 [&_p]:my-4 [&_section]:scroll-mt-24 [&_section+section]:mt-10 [&_section+section]:border-t [&_section+section]:border-line [&_section+section]:pt-10 [&_strong]:text-ink-950 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
              {sections}
            </div>
          </article>

          <div className="on-dark relative isolate overflow-hidden rounded-[22px] bg-ink-950 p-6 text-white sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-10 -z-10 size-56 rounded-full bg-aura-400/25 blur-3xl"
            />
            <div>
              <p className="font-display text-lg font-bold text-white">Questions about this policy?</p>
              <p className="mt-1 text-[15px] text-white/70">{SUPPORT_RESPONSE_NOTE}</p>
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-4 inline-flex h-11 max-w-full shrink-0 items-center gap-2 rounded-lg bg-white px-5 font-semibold break-all text-ink-950 hover:bg-aura-50 sm:mt-0"
            >
              <MailIcon size={18} /> {SUPPORT_EMAIL}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
