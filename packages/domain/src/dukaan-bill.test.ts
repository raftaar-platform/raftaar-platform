import { describe, expect, it } from "vitest";
import {
  BILL_MAX_LINES,
  BILL_NO_RE,
  billTotals,
  deviceCode,
  formatBillNo,
  isPaymentMode,
  mulDivRound,
  qtyMilli,
  returnRefund,
} from "./dukaan-bill";

describe("Dukaan OS bill totals (T-571)", () => {
  it("rounds each line half up to a paisa, then subtracts discounts", () => {
    // 1.5 kg at Rs 333.33/kg = 49999.5 paisa → 50000; minus Rs 10 line discount
    const t = billTotals(
      [
        { qty: 1.5, unitPriceMinor: 33333, discountMinor: 1000 },
        { qty: 3, unitPriceMinor: 6000, discountMinor: 0 },
      ],
      500,
    );
    expect(t).toEqual({
      lineAmounts: [49000, 18000],
      subtotalMinor: 67000,
      discountMinor: 500,
      totalMinor: 66500,
    });
  });
  it("refuses empty, oversized and broken bills", () => {
    expect(billTotals([])).toBe("NO_LINES");
    const line = { qty: 1, unitPriceMinor: 100, discountMinor: 0 };
    expect(billTotals(Array.from({ length: BILL_MAX_LINES + 1 }, () => line))).toBe(
      "TOO_MANY_LINES",
    );
    expect(billTotals([{ ...line, qty: 0 }])).toBe("BAD_QTY");
    expect(billTotals([{ ...line, qty: 1.2345 }])).toBe("BAD_QTY");
    expect(billTotals([{ ...line, unitPriceMinor: -1 }])).toBe("BAD_PRICE");
    expect(billTotals([{ ...line, unitPriceMinor: 1.5 }])).toBe("BAD_PRICE");
    expect(billTotals([{ ...line, discountMinor: 101 }])).toBe("BAD_DISCOUNT");
    expect(billTotals([{ ...line, discountMinor: 0.5 }])).toBe("BAD_DISCOUNT");
    expect(billTotals([line], 101)).toBe("BAD_DISCOUNT");
    expect(billTotals([line], -1)).toBe("BAD_DISCOUNT");
  });
  it("is exact for large amounts", () => {
    expect(mulDivRound(999_999_999, 1_000_000_000, 1000)).toBe(999_999_999_000_000);
    expect(mulDivRound(5, 1, 10)).toBe(1); // 0.5 → 1
    expect(mulDivRound(4, 1, 10)).toBe(0);
    expect(() => mulDivRound(1, 1, 0)).toThrow("DIV_BY_ZERO");
  });
  it("reads quantities in thousandths", () => {
    expect(qtyMilli(2.25)).toBe(2250);
    expect(qtyMilli(0.001)).toBe(1);
    expect(qtyMilli(-1)).toBeNull();
    expect(qtyMilli(Number.NaN)).toBeNull();
    expect(qtyMilli(2_000_000)).toBeNull();
    expect(qtyMilli(0.0004)).toBeNull();
  });
  it("knows payment modes", () => {
    expect(isPaymentMode("cash")).toBe(true);
    expect(isPaymentMode("udhaar")).toBe(false);
  });
});

describe("Dukaan OS returns (T-571)", () => {
  const basis = {
    soldQty: 3,
    lineAmountMinor: 1000,
    billSubtotalMinor: 2000,
    billDiscountMinor: 200,
    alreadyReturnedQty: 0,
  };
  it("refunds by quantity less the bill discount share, and never more in pieces than at once", () => {
    const one = returnRefund(basis, 1); // G=333, less round(333×200/2000)=33 → 300
    expect(one).toBe(300);
    const two = returnRefund({ ...basis, alreadyReturnedQty: 1 }, 1); // F(2)=667−67=600, −300
    expect(two).toBe(300);
    const three = returnRefund({ ...basis, alreadyReturnedQty: 2 }, 1); // F(3)=1000−100=900, −600
    expect(three).toBe(300);
    expect(returnRefund(basis, 3)).toBe(900);
  });
  it("has no discount share when the bill had none", () => {
    expect(returnRefund({ ...basis, billDiscountMinor: 0 }, 1)).toBe(333);
    expect(returnRefund({ ...basis, billSubtotalMinor: 0 }, 3)).toBe(1000);
  });
  it("refuses returning more than was sold or bad quantities", () => {
    expect(returnRefund({ ...basis, alreadyReturnedQty: 2 }, 2)).toBeNull();
    expect(returnRefund(basis, 0)).toBeNull();
    expect(returnRefund({ ...basis, alreadyReturnedQty: 0.0001 }, 1)).toBeNull();
    expect(returnRefund({ ...basis, soldQty: 0 }, 1)).toBeNull();
  });
});

describe("Dukaan OS bill numbers (T-571)", () => {
  it("makes offline numbers from a device code and a counter", () => {
    const d = deviceCode([0, 0.5, 0.99, 0.25]);
    expect(d).toBe("AS9J");
    expect(formatBillNo(d, 12)).toBe("AS9J-0012");
    expect(BILL_NO_RE.test(formatBillNo(d, 123456))).toBe(true);
    expect(BILL_NO_RE.test("IO01-12")).toBe(false);
  });
});
