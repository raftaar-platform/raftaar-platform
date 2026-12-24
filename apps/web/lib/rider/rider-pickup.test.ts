import { describe, expect, it } from "vitest";
import {
  cleanScan,
  isPickupFailReason,
  parsePickups,
  PICKUP_FAIL_REASONS,
  PICKUP_TEXT,
  pickupErrorFrom,
} from "./rider-pickup";

const ID = "8f6b1c2a-1234-4abc-9def-0123456789ab";

describe("rider pickups", () => {
  it("parses the run and drops malformed rows", () => {
    const rows = parsePickups([
      {
        id: ID,
        ref: "RXP-000012",
        date: "2026-12-08",
        slot: "morning",
        seller: "Ahmed Mobiles",
        address: "Shop 4, G-9 Markaz",
        phone: "+923001234567",
        note: null,
        parcels: [{ awb: "REPK0000000018", picked: true }, { awb: "REPK0000000026" }, { bad: 1 }],
      },
      { id: "x", slot: "morning", address: "a" },
      { id: ID, slot: "night", address: "a" },
      null,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.parcels).toEqual([
      { awb: "REPK0000000018", picked: true },
      { awb: "REPK0000000026", picked: false },
    ]);
    expect(parsePickups("nope")).toEqual([]);
  });
  it("maps database errors", () => {
    expect(pickupErrorFrom("NOT_IN_THIS_PICKUP")).toBe("not_in_pickup");
    expect(pickupErrorFrom("PICKUP_CLOSED")).toBe("closed");
    expect(pickupErrorFrom("NOT_FOUND")).toBe("not_yours");
    expect(pickupErrorFrom("SIGNATURE_REQUIRED")).toBe("signature");
    expect(pickupErrorFrom("ALREADY_SCANNED_COMPLETE_INSTEAD")).toBe("complete_instead");
    expect(pickupErrorFrom("boom")).toBe("failed");
  });
  it("cleans scans", () => {
    expect(cleanScan(" repk0000000018 ")).toBe("REPK0000000018");
    expect(cleanScan("12")).toBeNull();
    expect(cleanScan("REPK-1")).toBeNull();
  });
  it("knows the same reasons as the database", () => {
    expect(PICKUP_FAIL_REASONS).toEqual([
      "seller_closed",
      "not_ready",
      "seller_unreachable",
      "address_wrong",
      "seller_refused",
      "other",
    ]);
    expect(isPickupFailReason("seller_closed")).toBe(true);
    expect(isPickupFailReason("because")).toBe(false);
  });
  it("has every text in both languages", () => {
    expect(Object.keys(PICKUP_TEXT.ur).sort()).toEqual(Object.keys(PICKUP_TEXT.en).sort());
    expect(Object.keys(PICKUP_TEXT.ur.errors).sort()).toEqual(
      Object.keys(PICKUP_TEXT.en.errors).sort(),
    );
    expect(Object.keys(PICKUP_TEXT.ur.reasons).sort()).toEqual([...PICKUP_FAIL_REASONS].sort());
  });
});
