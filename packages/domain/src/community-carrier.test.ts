import { describe, expect, it } from "vitest";
import {
  compareBags,
  isoWeekday,
  nextOfferStatus,
  normalBagId,
  offerDateOk,
  offerKgOk,
  parseBagIds,
  routeMatches,
  travelsThatDay,
} from "./community-carrier.js";

describe("community carrier route offers (T-300 slice 2)", () => {
  it("normalises bag IDs", () => {
    expect(normalBagId(" tb-00 12 ")).toBe("TB-0012");
    expect(normalBagId("ab")).toBeNull();
    expect(normalBagId("TB_01")).toBeNull();
  });

  it("parses a bag list", () => {
    expect(parseBagIds("tb-0001\nTB-0002, tb-0003")).toEqual({
      ids: ["TB-0001", "TB-0002", "TB-0003"],
      error: null,
    });
    expect(parseBagIds("  \n ").error).toBe("none");
    expect(parseBagIds("TB-0001\ntb-0001").error).toBe("duplicate");
    expect(parseBagIds("TB-0001\nx").error).toBe("bad_id");
    const eleven = Array.from({ length: 11 }, (_, i) => `TB-${1000 + i}`).join("\n");
    expect(parseBagIds(eleven).error).toBe("too_many");
  });

  it("compares scanned bags with the offer", () => {
    expect(compareBags(["A1A1", "B2B2"], ["B2B2", "A1A1"])).toEqual({
      missing: [],
      extra: [],
      allPresent: true,
    });
    expect(compareBags(["A1A1", "B2B2"], ["A1A1", "C3C3"])).toEqual({
      missing: ["B2B2"],
      extra: ["C3C3"],
      allPresent: false,
    });
  });

  it("matches routes in both directions", () => {
    const c = { fromNode: "isb", toNode: "ryk" };
    expect(routeMatches(c, { originNode: "isb", destinationNode: "ryk" })).toBe(true);
    expect(routeMatches(c, { originNode: "ryk", destinationNode: "isb" })).toBe(true);
    expect(routeMatches(c, { originNode: "isb", destinationNode: "lhr" })).toBe(false);
  });

  it("knows weekdays", () => {
    expect(isoWeekday("2026-12-28")).toBe(1); // Monday
    expect(isoWeekday("2026-12-27")).toBe(7); // Sunday
    expect(travelsThatDay([1, 5], "2026-12-28")).toBe(true);
    expect(travelsThatDay([2], "2026-12-28")).toBe(false);
  });

  it("moves offers through their statuses only in order", () => {
    expect(nextOfferStatus("OPEN", "accept")).toBe("ACCEPTED");
    expect(nextOfferStatus("ACCEPTED", "handover")).toBe("HANDED_OVER");
    expect(nextOfferStatus("HANDED_OVER", "receive")).toBe("RECEIVED");
    expect(nextOfferStatus("ACCEPTED", "cancel")).toBe("CANCELLED");
    expect(nextOfferStatus("HANDED_OVER", "cancel")).toBeNull();
    expect(nextOfferStatus("ACCEPTED", "accept")).toBeNull();
  });

  it("checks date window and weight", () => {
    expect(offerDateOk("2026-12-24", "2026-12-24")).toBe(true);
    expect(offerDateOk("2027-01-07", "2026-12-24")).toBe(true);
    expect(offerDateOk("2027-01-08", "2026-12-24")).toBe(false);
    expect(offerDateOk("2026-12-23", "2026-12-24")).toBe(false);
    expect(offerDateOk("24-12-2026", "2026-12-24")).toBe(false);
    expect(offerKgOk(12.5)).toBe(true);
    expect(offerKgOk(0)).toBe(false);
    expect(offerKgOk(26)).toBe(false);
    expect(offerKgOk(Number.NaN)).toBe(false);
  });
});
