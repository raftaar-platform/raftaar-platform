import { describe, expect, it } from "vitest";
import {
  dropoffLabel,
  dropoffRowError,
  parseDropoffNo,
  parseDropoffReceipt,
  parseDropoffResult,
} from "./counter-dropoff";

describe("drop-off receipt numbers", () => {
  it("formats and parses", () => {
    expect(dropoffLabel(42)).toBe("RXD-000042");
    expect(parseDropoffNo("RXD-000042")).toBe(42);
    expect(parseDropoffNo("rxd-7")).toBe(7);
    expect(parseDropoffNo("42")).toBe(42);
    expect(parseDropoffNo("0")).toBeNull();
    expect(parseDropoffNo("RX-42")).toBeNull();
    expect(parseDropoffNo("42; drop")).toBeNull();
  });
});

describe("parseDropoffResult", () => {
  it("keeps good rows and receipts, drops junk", () => {
    const r = parseDropoffResult({
      rows: [
        { awb: "REPK0000000001", ok: true },
        { awb: "REPK0000000002", ok: false, error: "NOT_WAITING_FOR_PICKUP", state: "IN_HUB" },
        { nope: 1 },
      ],
      receipts: [{ receipt_no: 3, seller: "Drop Shop", count: 1 }, { receipt_no: "x" }],
    });
    expect(r.rows).toHaveLength(2);
    expect(r.rows[1]).toEqual({
      awb: "REPK0000000002",
      ok: false,
      error: "NOT_WAITING_FOR_PICKUP",
      state: "IN_HUB",
    });
    expect(r.receipts).toEqual([{ receiptNo: 3, seller: "Drop Shop", count: 1 }]);
    expect(parseDropoffResult(null)).toEqual({ rows: [], receipts: [] });
  });
});

describe("parseDropoffReceipt", () => {
  it("reads the receipt", () => {
    const r = parseDropoffReceipt({
      receipt_no: 5,
      at: "2026-12-03T10:00:00Z",
      awbs: ["REPK0000000001", 7],
      seller: "Drop Shop",
      node: "ISB-HUB-01",
      city: "Islamabad",
      taken_by: "Ahmed",
    });
    expect(r?.awbs).toEqual(["REPK0000000001"]);
    expect(r?.takenBy).toBe("Ahmed");
    expect(parseDropoffReceipt({ receipt_no: 5 })).toBeNull();
  });
});

describe("dropoffRowError", () => {
  it("maps codes", () => {
    expect(dropoffRowError("NOT_FOUND")).toBe("not_found");
    expect(dropoffRowError("NOT_A_SELLER_PARCEL")).toBe("walk_in");
    expect(dropoffRowError("NOT_WAITING_FOR_PICKUP")).toBe("not_waiting");
    expect(dropoffRowError("XX")).toBe("other");
    expect(dropoffRowError(undefined)).toBe("other");
  });
});
