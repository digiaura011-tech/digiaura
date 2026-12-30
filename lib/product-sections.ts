/**
 * Splits a product's markdown description for the redesigned product page
 * (docs/ui-redesign.md): the "What's included" bullet list is shown as a file
 * list, the rest of the description is rendered by lib/markdown.ts as before.
 *
 * Pure and dependency-free. Items are returned as plain text (inline markdown
 * removed) and rendered as escaped React text, so nothing bypasses the
 * sanitised markdown renderer. If there is no such section, or it has no list
 * items, the description is returned unchanged and `included` is empty.
 */

export type IncludedItem = {
  /** Item text without the trailing "(format)". */
  name: string;
  /** Text in a trailing pair of parentheses, e.g. "PDF" or "course". */
  format?: string;
};

export type ProductSections = {
  /** Description with the "What's included" heading + list removed. */
  body: string;
  included: IncludedItem[];
};

const INCLUDED_HEADING = /^#{1,6}[ \t]+what(?:'|’)?s[ \t]+included[ \t]*#*[ \t]*$/i;
const LIST_ITEM = /^[ \t]{0,3}[-*+][ \t]+(.+)$/;
const ANY_HEADING = /^#{1,6}[ \t]+/;

/** Removes inline markdown (links, emphasis, code) and collapses whitespace. */
export function plainInline(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Ebook (PDF)" → { name: "Ebook", format: "PDF" }. */
export function describeIncluded(item: string): IncludedItem {
  const text = plainInline(item);
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(text);
  if (match && match[1]) return { name: match[1], format: match[2].trim() };
  return { name: text };
}

export function splitProductDescription(markdown: string | null | undefined): ProductSections {
  const source = markdown ?? "";
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => INCLUDED_HEADING.test(line.trim()));
  if (start === -1) return { body: source, included: [] };

  const items: string[] = [];
  let end = start + 1;
  // Skip blank lines between the heading and the list.
  while (end < lines.length && lines[end].trim() === "") end += 1;
  while (end < lines.length) {
    const line = lines[end];
    const item = LIST_ITEM.exec(line);
    if (item) {
      items.push(item[1]);
      end += 1;
      continue;
    }
    // Continuation line of the previous item (indented, not a heading).
    if (items.length > 0 && /^[ \t]{2,}\S/.test(line) && !ANY_HEADING.test(line.trim())) {
      items[items.length - 1] += ` ${line.trim()}`;
      end += 1;
      continue;
    }
    break;
  }

  const included = items.map(describeIncluded).filter((item) => item.name !== "");
  if (included.length === 0) return { body: source, included: [] };

  const body = [...lines.slice(0, start), ...lines.slice(end)]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { body, included };
}
