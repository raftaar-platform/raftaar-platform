import { describe, expect, it } from "vitest";
import { gateFor, parseBookingContext } from "../lib/booking/booking-context";

describe("booking gate", () => {
  it("opens only for an approved seller with an active rate card", () => {
    const open = parseBookingContext({
      seller: "s1",
      pickup_city: "c1",
      can_book: true,
      cod_limit_minor: 1000000,
      rates_active: true,
    });
    expect(gateFor(open)).toBe("open");
    expect(open.codLimitMinor).toBe(1_000_000);
    expect(gateFor({ ...open, ratesActive: false })).toBe("no_rates");
    expect(gateFor({ ...open, canBook: false })).toBe("in_review");
    expect(gateFor(parseBookingContext({ seller: null }))).toBe("no_seller");
    expect(gateFor(parseBookingContext("junk"))).toBe("no_seller");
  });
});
