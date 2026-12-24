import { describe, expect, it } from "vitest";
import {
  asFilter,
  asPage,
  canRequestPickup,
  cleanSearch,
  isPickupDate,
  parseParcelRows,
  pickupDates,
  pickupErrorFrom,
} from "../lib/booking/parcels-list";

describe("parcel list inputs", () => {
  it("keeps search text safe for a database filter", () => {
    expect(cleanSearch("REPK0000000018")).toBe("REPK0000000018");
    expect(cleanSearch("a,b)or(1=1%")).toBe("abor11");
    expect(cleanSearch("  احمد   علی ")).toBe("احمد علی");
    expect(cleanSearch(5)).toBe("");
  });

  it("falls back to safe defaults", () => {
    expect(asFilter("ready")).toBe("ready");
    expect(asFilter("drop table")).toBe("all");
    expect(asPage("3")).toBe(3);
    expect(asPage("-1")).toBe(1);
    expect(asPage("2.5")).toBe(1);
  });
});

describe("pickup dates (Pakistan time, same rule as the database)", () => {
  it("offers today before 12:00 PKT and the next 7 days", () => {
    const morning = new Date("2026-12-01T05:00:00Z"); // 10:00 PKT
    const d = pickupDates(morning);
    expect(d[0]).toBe("2026-12-01");
    expect(d).toHaveLength(8);
    expect(d.at(-1)).toBe("2026-12-08");
  });

  it("drops today after the noon cut-off and handles the PKT date change", () => {
    expect(pickupDates(new Date("2026-12-01T08:00:00Z"))[0]).toBe("2026-12-02"); // 13:00 PKT
    expect(pickupDates(new Date("2026-12-01T20:00:00Z"))[0]).toBe("2026-12-02"); // 01:00 PKT next day
    expect(isPickupDate("2026-12-01", new Date("2026-12-01T08:00:00Z"))).toBe(false);
    expect(isPickupDate("2026-12-20", new Date("2026-12-01T05:00:00Z"))).toBe(false);
  });
});

describe("rows and errors", () => {
  it("lets only booked parcels not already asked for be ticked", () => {
    const rows = parseParcelRows(
      [
        {
          id: "a",
          awb: "REPK0000000018",
          state: "BOOKED",
          receiver_name: "Ahmed",
          cities: { name: "Rawalpindi" },
        },
        { id: "b", awb: "REPK0000000026", state: "BOOKED" },
        { id: "c", awb: "REPK0000000034", state: "DELIVERED" },
        { id: "d", awb: "X", state: "NOPE" },
      ],
      new Set(["b"]),
    );
    expect(rows).toHaveLength(3);
    expect(rows.map(canRequestPickup)).toEqual([true, false, false]);
    expect(rows[0]?.city).toBe("Rawalpindi");
  });

  it("maps database errors to messages", () => {
    expect(pickupErrorFrom("ALREADY_IN_PICKUP")).toBe("already");
    expect(pickupErrorFrom("SAME_DAY_CUTOFF")).toBe("cutoff");
    expect(pickupErrorFrom("boom")).toBe("failed");
  });
});
