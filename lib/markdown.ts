import { createElement } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

type MarkdownProps = {
  content: string;
  className?: string;
};

/**
 * XSS-safe markdown renderer for admin-entered product descriptions
 * (specs.md §2 — react-markdown + rehype-sanitize default GitHub schema).
 * Raw HTML is not parsed; unsafe URLs are stripped by the sanitize schema.
 */
export function Markdown({ content, className }: MarkdownProps) {
  return createElement(
    "div",
    { className: ["markdown-body", className].filter(Boolean).join(" ") },
    createElement(ReactMarkdown, { rehypePlugins: [rehypeSanitize] }, content),
  );
}
