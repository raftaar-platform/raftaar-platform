import { describe, expect, it } from "vitest";
import { keywordList, parseRooms, parseZones } from "./hub-sort";

describe("hub sort parsing", () => {
  it("reads zones", () => {
    expect(
      parseZones([{ id: "z1", name: "F-7", keywords: ["F-7", 3], usual_rider_id: null }]),
    ).toEqual([{ id: "z1", name: "F-7", keywords: ["F-7"], usualRider: null }]);
    expect(parseZones(null)).toEqual([]);
  });
  it("reads rider room", () => {
    const r = parseRooms([
      {
        id: "r1",
        cash_status: "OK",
        limit_minor: "3000000",
        parcel_cap: "10",
        exposure_minor: 1000000,
        parcels_out: 4,
      },
      {
        id: "r2",
        cash_status: "OVERDUE",
        limit_minor: null,
        parcel_cap: null,
        exposure_minor: 0,
        parcels_out: 0,
      },
    ]);
    expect(r.r1).toEqual({ blocked: false, cashRoomMinor: 2_000_000, parcelRoom: 6 });
    expect(r.r2?.blocked).toBe(true);
  });
  it("cleans keyword text", () => {
    expect(keywordList("F-7, Jinnah Super; F-7\nx")).toEqual(["F-7", "Jinnah Super"]);
  });
});
