import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown, headingComponents, stripLeadingTitleHeading } from "@/lib/markdown";

const render = (props: Parameters<typeof Markdown>[0]) => renderToStaticMarkup(createElement(Markdown, props));

describe("stripLeadingTitleHeading", () => {
  it("drops a first-line heading that repeats the title", () => {
    expect(stripLeadingTitleHeading("# Lead Follow-up Automation\n\nBody text.", "Lead Follow-up Automation")).toBe("Body text.");
  });

  it("matches case-, whitespace- and emphasis-insensitively, any ATX level", () => {
    expect(stripLeadingTitleHeading("  ##  **The AI-First  Solopreneur** ##\nBody", "the ai-first solopreneur")).toBe("Body");
  });

  it("keeps a different first heading", () => {
    const md = "# What's included\n\n- One file";
    expect(stripLeadingTitleHeading(md, "Lead Follow-up Automation")).toBe(md);
  });

  it("only looks at the first line, not later headings", () => {
    const md = "Intro paragraph.\n\n# Lead Follow-up Automation";
    expect(stripLeadingTitleHeading(md, "Lead Follow-up Automation")).toBe(md);
  });

  it("is a no-op without a title", () => {
    expect(stripLeadingTitleHeading("# Title\nBody", undefined)).toBe("# Title\nBody");
  });
});

describe("headingComponents", () => {
  it("shifts levels and caps at h6", () => {
    expect(headingComponents(3)).toMatchObject({ h1: "h3", h2: "h4", h3: "h5", h4: "h6", h5: "h6", h6: "h6" });
  });
});

describe("Markdown", () => {
  const description =
    "# Digital Business Starter Bundle\n\nEverything you need.\n\n## What's included\n- Practical AI for Small Teams (course)";

  it("never renders an <h1> and does not repeat the title", () => {
    const html = render({ content: description, title: "Digital Business Starter Bundle", baseHeadingLevel: 3 });
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("Digital Business Starter Bundle");
    expect(html).toContain("<h4>What&#x27;s included</h4>");
    expect(html).toContain("<p>Everything you need.</p>");
  });

  it("defaults to h2 for a top-level heading when no title matches", () => {
    const html = render({ content: "# Overview\n\nText" });
    expect(html).toContain("<h2>Overview</h2>");
    expect(html).not.toContain("<h1");
  });

  it("still sanitizes unsafe markup and URLs", () => {
    const html = render({ content: '<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror="alert(1)">' });
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("onerror");
  });
});
