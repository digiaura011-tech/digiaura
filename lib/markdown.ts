import { createElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

type HeadingTag = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

type MarkdownProps = {
  content: string;
  className?: string;
  /**
   * The page's own title for this content (e.g. the product title). A
   * leading Markdown heading with the same text is dropped so the title is
   * not shown twice.
   */
  title?: string;
  /**
   * Heading level that a Markdown `#` renders as (default 2). The page keeps
   * its single <h1>; deeper levels shift by the same amount, capped at h6.
   */
  baseHeadingLevel?: 2 | 3 | 4 | 5 | 6;
};

const HEADING_TAGS: HeadingTag[] = ["h1", "h2", "h3", "h4", "h5", "h6"];

function normalizeHeadingText(value: string): string {
  return value
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Removes a first-line ATX heading (`# Title`, `## Title`, …) whose text
 * equals `title`. Only the very first non-blank line is considered; any other
 * heading, or a different first heading, is left untouched.
 */
export function stripLeadingTitleHeading(content: string, title?: string): string {
  if (!title) return content;
  const match = content.match(/^\s*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*(?:\r?\n|$)/);
  if (!match) return content;
  if (normalizeHeadingText(match[1]) !== normalizeHeadingText(title)) return content;
  return content.slice(match[0].length).replace(/^\s*\n/, "");
}

/** Maps Markdown h1…h6 to tags starting at `base` (h1 → h`base`, …, capped at h6). */
export function headingComponents(base: number): Components {
  const components: Components = {};
  HEADING_TAGS.forEach((tag, index) => {
    const level = Math.min(6, base + index);
    components[tag] = `h${level}` as HeadingTag;
  });
  return components;
}

/**
 * XSS-safe markdown renderer for admin-entered product descriptions
 * (specs.md §2 — react-markdown + rehype-sanitize default GitHub schema).
 * Raw HTML is not parsed; unsafe URLs are stripped by the sanitize schema.
 * Headings are shifted below the page heading (one <h1> per page), and a
 * leading heading that repeats `title` is not rendered.
 */
export function Markdown({ content, className, title, baseHeadingLevel = 2 }: MarkdownProps) {
  return createElement(
    "div",
    { className: ["markdown-body", className].filter(Boolean).join(" ") },
    createElement(
      ReactMarkdown,
      { rehypePlugins: [rehypeSanitize], components: headingComponents(baseHeadingLevel) },
      stripLeadingTitleHeading(content, title),
    ),
  );
}
