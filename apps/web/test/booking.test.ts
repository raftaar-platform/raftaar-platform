import { describe, expect, it } from "vitest";
import {
  bookingErrorFrom,
  codLimitFrom,
  kgToGrams,
  quoteView,
  rupeesToMinor,
  serviceFor,
} from "../lib/booking/booking";

describe("booking form helpers", () => {
  it("picks the service from the route", () => {
    expect(serviceFor("isb", "isb")).toBe("intra_city");
    expect(serviceFor("rwp", "isb")).toBe("inter_city");
    expect(serviceFor("rwp", null)).toBe("inter_city");
  });

  it("reads weight in kg", () => {
    expect(kgToGrams("1.25")).toBe(1250);
    expect(kgToGrams("0,5")).toBe(500);
    expect(kgToGrams("2")).toBe(2000);
    expect(kgToGrams("0")).toBeNull();
    expect(kgToGrams("101")).toBeNull();
    expect(kgToGrams("1.2345")).toBeNull();
    expect(kgToGrams("abc")).toBeNull();
    expect(kgToGrams("")).toBeNull();
  });

  it("reads rupees as paisa", () => {
    expect(rupeesToMinor("")).toBe(0);
    expect(rupeesToMinor("3,500")).toBe(350_000);
    expect(rupeesToMinor("10.5")).toBeNull();
    expect(rupeesToMinor("-1")).toBeNull();
  });

  it("explains database errors", () => {
    expect(bookingErrorFrom("COD_OVER_LIMIT:1000000")).toBe("cod_limit");
    expect(codLimitFrom("COD_OVER_LIMIT:1000000")).toBe(1_000_000);
    expect(codLimitFrom("nope")).toBeNull();
    expect(bookingErrorFrom("SELLER_NOT_APPROVED")).toBe("not_approved");
    expect(bookingErrorFrom("NO_ACTIVE_PRICING for PK")).toBe("no_rates");
    expect(
      bookingErrorFrom('new row violates check constraint "parcels_receiver_phone_check"'),
    ).toBe("phone");
    expect(bookingErrorFrom("something else")).toBe("failed");
  });

  it("reads a quote safely", () => {
    expect(quoteView({ delivery_fee_minor: 22000, tax_minor: "3960", total_minor: 25960 })).toEqual(
      {
        deliveryMinor: 22000,
        codFeeMinor: 0,
        insuranceMinor: 0,
        taxMinor: 3960,
        totalMinor: 25960,
      },
    );
    expect(quoteView(null).totalMinor).toBe(0);
  });
});
