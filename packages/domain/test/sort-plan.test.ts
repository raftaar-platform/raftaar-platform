import { describe, expect, it } from "vitest";
import { planRun, riderRoom, zoneFor } from "../src/sort-plan.js";

const zones = [
  { id: "f7", keywords: ["F-7", "Jinnah Super"] },
  { id: "blue", keywords: ["Blue Area"] },
  { id: "g9", keywords: ["G-9", "Karachi Company"] },
];

describe("zoneFor", () => {
  it("matches keywords ignoring spaces, dashes and case", () => {
    expect(zoneFor("House 1, Street 2, F7/3, Islamabad", zones)).toBe("f7");
    expect(zoneFor("flat 3, blue-area", zones)).toBe("blue");
    expect(zoneFor("near karachi company g 9 markaz", zones)).toBe("g9");
  });
  it("returns null when nothing matches", () => {
    expect(zoneFor("Bahria Town Phase 7", zones)).toBeNull();
    expect(zoneFor("", zones)).toBeNull();
  });
  it("ignores one-letter keywords", () => {
    expect(zoneFor("anything", [{ id: "x", keywords: ["a"] }])).toBeNull();
  });
});

describe("riderRoom", () => {
  it("employees have no caps", () => {
    expect(
      riderRoom({
        cashStatus: "OK",
        limitMinor: null,
        exposureMinor: 5,
        parcelCap: null,
        parcelsOut: 3,
      }),
    ).toEqual({
      blocked: false,
      cashRoomMinor: null,
      parcelRoom: null,
    });
  });
  it("freelancers have cash and parcel room left", () => {
    expect(
      riderRoom({
        cashStatus: "OK",
        limitMinor: 3_000_000,
        exposureMinor: 1_000_000,
        parcelCap: 10,
        parcelsOut: 4,
      }),
    ).toEqual({ blocked: false, cashRoomMinor: 2_000_000, parcelRoom: 6 });
  });
  it("locked cash blocks the rider", () => {
    expect(
      riderRoom({
        cashStatus: "LOCKED",
        limitMinor: null,
        exposureMinor: 0,
        parcelCap: null,
        parcelsOut: 0,
      }).blocked,
    ).toBe(true);
  });
});

describe("planRun", () => {
  const ps = [
    { awb: "A", codMinor: 1_000_000 },
    { awb: "B", codMinor: 1_500_000 },
    { awb: "C", codMinor: 0 },
    { awb: "D", codMinor: 500_000 },
  ];
  it("fills up to the cash room, skipping what does not fit", () => {
    expect(planRun(ps, { blocked: false, cashRoomMinor: 1_600_000, parcelRoom: null })).toEqual({
      take: ["A", "C", "D"],
      leave: ["B"],
      codMinor: 1_500_000,
    });
  });
  it("respects the parcel room and the 100 cap", () => {
    expect(planRun(ps, { blocked: false, cashRoomMinor: null, parcelRoom: 2 }).take).toEqual([
      "A",
      "B",
    ]);
    expect(
      planRun(ps, { blocked: false, cashRoomMinor: null, parcelRoom: null }, 3).take,
    ).toHaveLength(3);
  });
  it("gives nothing to a blocked rider", () => {
    expect(planRun(ps, { blocked: true, cashRoomMinor: null, parcelRoom: null }).take).toEqual([]);
  });
});
