import { describe, expect, it } from "vitest";
import { describeIncluded, plainInline, splitProductDescription } from "@/lib/product-sections";

const LEAD =
  "# Lead Follow-up Automation\n\nTurn every new enquiry into a nurtured conversation - automatically.\n\n## What's included\n- A guided workflow blueprint you can rebuild in your CRM or automation tool\n- A step-by-step setup checklist\n- Suggested follow-up messages for days 1, 3 and 7\n\n## Who it's for\nFreelancers and small teams.";

describe("splitProductDescription", () => {
  it("extracts the What's included list and keeps the rest", () => {
    const { body, included } = splitProductDescription(LEAD);
    expect(included.map((i) => i.name)).toEqual([
      "A guided workflow blueprint you can rebuild in your CRM or automation tool",
      "A step-by-step setup checklist",
      "Suggested follow-up messages for days 1, 3 and 7",
    ]);
    expect(body).not.toMatch(/What's included/);
    expect(body).toContain("# Lead Follow-up Automation");
    expect(body).toContain("## Who it's for\nFreelancers and small teams.");
  });

  it("keeps a trailing paragraph after the list and reads (format)", () => {
    const md = "Intro\n\n## What’s included\n- Practical AI for Small Teams (course)\n- The AI-First Solopreneur (ebook)\n\nDelivered as one ZIP file.";
    const { body, included } = splitProductDescription(md);
    expect(included).toEqual([
      { name: "Practical AI for Small Teams", format: "course" },
      { name: "The AI-First Solopreneur", format: "ebook" },
    ]);
    expect(body).toBe("Intro\n\nDelivered as one ZIP file.");
  });

  it("returns the description unchanged without the section", () => {
    const md = "# Course\n\n## What you'll learn\n- One\n- Two";
    expect(splitProductDescription(md)).toEqual({ body: md, included: [] });
    expect(splitProductDescription(null)).toEqual({ body: "", included: [] });
  });

  it("returns the description unchanged when the heading has no list", () => {
    const md = "## What's included\nEverything in one file.";
    expect(splitProductDescription(md)).toEqual({ body: md, included: [] });
  });
});

describe("inline helpers", () => {
  it("strips inline markdown and links", () => {
    expect(plainInline("**Bold** [guide](https://x.y) `code`")).toBe("Bold guide code");
    expect(plainInline("<script>alert(1)</script>")).toBe("<script>alert(1)</script>");
  });
  it("describes items", () => {
    expect(describeIncluded("Setup guide (PDF)")).toEqual({ name: "Setup guide", format: "PDF" });
    expect(describeIncluded("Workflow file")).toEqual({ name: "Workflow file" });
  });
});
