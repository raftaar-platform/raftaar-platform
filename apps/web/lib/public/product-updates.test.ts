import { describe, expect, it } from "vitest";
import { latestUpdates, parseUpdate, updateFromPr } from "./product-updates";

const BODY = `Some engineering notes.

## Public update

Headline: Help with addresses before you book
Hook: A clear address means your parcel arrives the first time.
- The form tells you if a house number is missing
- Works in Urdu and English
CTA: Book a pickup at https://raftaarexpress.pk/send

## Public update (Urdu)

Headline: بکنگ سے پہلے پتے میں مدد
Hook: صاف پتہ ہو تو پارسل پہلی بار میں پہنچتا ہے۔
- اردو اور انگریزی دونوں میں
CTA: پک اپ بک کریں: https://raftaarexpress.pk/send

🤖 Generated with [Claude Code](https://claude.com/claude-code)
https://claude.ai/code/session_x`;

describe("product updates", () => {
  it("reads both languages from a merged pull request", () => {
    const u = updateFromPr({ number: 228, merged_at: "2026-12-24T12:00:00Z", body: BODY });
    expect(u?.en.headline).toBe("Help with addresses before you book");
    expect(u?.en.bullets).toHaveLength(2);
    expect(u?.en.cta).toEqual({ label: "Book a pickup", href: "https://raftaarexpress.pk/send" });
    expect(u?.ur?.headline).toBe("بکنگ سے پہلے پتے میں مدد");
    expect(u?.ur?.cta?.label).toBe("پک اپ بک کریں");
  });
  it("skips unmerged and update-less pull requests", () => {
    expect(updateFromPr({ number: 1, merged_at: null, body: BODY })).toBeNull();
    expect(
      updateFromPr({ number: 2, merged_at: "2026-12-24T12:00:00Z", body: "no sections" }),
    ).toBeNull();
  });
  it("lists newest first and skips the rest", () => {
    const list = latestUpdates([
      { number: 1, merged_at: "2026-12-20T10:00:00Z", body: BODY },
      { number: 2, merged_at: null, body: BODY },
      { number: 3, merged_at: "2026-12-24T10:00:00Z", body: BODY },
    ]);
    expect(list.map((u) => u.id)).toEqual([3, 1]);
  });
  it("links only to our own site", () => {
    const u = parseUpdate("Headline: Hello there\nHook: x\nCTA: Read it at https://example.com/x");
    expect(u?.cta).toBeNull();
  });
});
