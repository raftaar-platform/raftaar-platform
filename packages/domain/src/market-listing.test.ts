import { describe, expect, it } from "vitest";
import { listingActions, listingProblem, percentOff, rupeesToMinor } from "./market-listing";

const ok = { titleEn: "Cotton T-shirt", priceRupees: 999, returnDays: 7 };

describe("listingProblem", () => {
  it("accepts a normal listing", () => {
    expect(listingProblem(ok)).toBeNull();
    expect(listingProblem({ ...ok, titleUr: "سوتی ٹی شرٹ", compareAtRupees: 1299 })).toBeNull();
  });
  it("checks titles", () => {
    expect(listingProblem({ ...ok, titleEn: " ab " })).toBe("title");
    expect(listingProblem({ ...ok, titleUr: "ab" })).toBe("title");
    expect(listingProblem({ ...ok, titleEn: "x".repeat(121) })).toBe("title");
  });
  it("checks price, was-price and return days", () => {
    expect(listingProblem({ ...ok, priceRupees: 0.5 })).toBe("price");
    expect(listingProblem({ ...ok, priceRupees: 500_001 })).toBe("price");
    expect(listingProblem({ ...ok, priceRupees: Number.NaN })).toBe("price");
    expect(listingProblem({ ...ok, compareAtRupees: 999 })).toBe("compare_at");
    expect(listingProblem({ ...ok, returnDays: 31 })).toBe("return_days");
    expect(listingProblem({ ...ok, returnDays: 2.5 })).toBe("return_days");
    expect(listingProblem({ ...ok, descriptionEn: "x".repeat(2001) })).toBe("description");
  });
});

describe("listing helpers", () => {
  it("converts rupees and shows percent off", () => {
    expect(rupeesToMinor(999.5)).toBe(99950);
    expect(percentOff(99900, 129900)).toBe(23);
    expect(percentOff(99900, null)).toBeNull();
    expect(percentOff(99900, 99900)).toBeNull();
  });
  it("lists allowed actions per status", () => {
    expect(listingActions("draft")).toEqual(["submit", "remove"]);
    expect(listingActions("live")).toEqual(["pause", "remove"]);
    expect(listingActions("paused")).toEqual(["resume", "remove"]);
    expect(listingActions("removed")).toEqual([]);
    expect(listingActions("review")).toEqual(["remove"]);
    expect(listingActions("rejected")).toEqual(["submit", "remove"]);
  });
});
