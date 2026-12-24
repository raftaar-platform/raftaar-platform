import { describe, expect, it } from "vitest";
import { kg, labelDate, localPhone, parseAwbList, parseLabelRows } from "../lib/booking/labels";

describe("labels", () => {
  it("keeps valid AWBs once, in order, from commas, spaces or repeats", () => {
    const valid = "REPK0000000018";
    expect(parseAwbList([`${valid}, bad`, valid.toLowerCase()])).toEqual([valid]);
    expect(parseAwbList(undefined)).toEqual([]);
  });

  it("formats phone, weight and date the way riders read them", () => {
    expect(localPhone("+923001234567")).toBe("0300 1234567");
    expect(kg(800)).toBe("0.80 kg");
    expect(labelDate("2026-11-30T20:30:00Z")).toBe("01 Dec 2026");
  });

  it("reads database rows defensively", () => {
    expect(parseLabelRows(null)).toEqual([]);
    const [r] = parseLabelRows([{ awb: "X", cod_amount_minor: "350000", seller_phone: null }]);
    expect(r?.codMinor).toBe(350_000);
    expect(r?.sellerPhone).toBeNull();
  });
});
