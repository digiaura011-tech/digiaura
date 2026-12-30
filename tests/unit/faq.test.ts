import { describe, expect, it } from "vitest";
import { DOWNLOAD_MAX_COUNT, DOWNLOAD_TOKEN_TTL_DAYS } from "@/lib/download";
import { FAQ_LINK_DAYS, FAQ_LINK_MAX_DOWNLOADS, FAQ_ITEMS, faqItems } from "@/components/faq";

describe("FAQ content", () => {
  it("states the real download-link limits", () => {
    expect(FAQ_LINK_DAYS).toBe(DOWNLOAD_TOKEN_TTL_DAYS);
    expect(FAQ_LINK_MAX_DOWNLOADS).toBe(DOWNLOAD_MAX_COUNT);
  });
  it("has unique ids and picks items in order", () => {
    expect(new Set(FAQ_ITEMS.map((f) => f.id)).size).toBe(FAQ_ITEMS.length);
    expect(faqItems(["refund", "how-pay", "nope"]).map((f) => f.id)).toEqual(["refund", "how-pay"]);
  });
});
